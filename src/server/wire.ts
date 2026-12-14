/**
 * Production wiring: the agent's ports over Atlas and the landed lanes, the
 * orchestrator, and the HTTP services. Anything not landed stays on demoPorts.
 */
import type { Db } from "mongodb";
import { FakeVoyage } from "../adapters/fakes.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { createAgent } from "../agent/agent.ts";
import { openCheckpointer } from "../agent/default.ts";
import { demoPorts } from "../agent/demo-ports.ts";
import { platformAppliers } from "../approve/appliers.ts";
import { makeApprover } from "../approve/approve.ts";
import { collections } from "../core/db.ts";
import { analyzeChange } from "../impact/analyze.ts";
import { rememberFix } from "../memory/remember.ts";
import { similar, type Embedder, type SimilarResult } from "../memory/similar.ts";
import type { Logger } from "./log.ts";
import { createOrchestrator, stagePorts } from "./orchestrator.ts";
import { HttpError, type Services } from "./routes.ts";

export interface WireOptions {
  uri?: string;
  dbName?: string;
  env?: NodeJS.ProcessEnv;
  log: Logger;
  embedder?: Embedder;
}

export async function wire(db: Db, opts: WireOptions) {
  const c = collections(db);
  const env = opts.env ?? process.env;
  const embedder = opts.embedder ?? voyageFromEnv(env) ?? new FakeVoyage();
  const approver = makeApprover({
    store: {
      insert: async (a) => void (await c.approvals.insertOne(a)),
      update: async (id, patch) => void (await c.approvals.updateOne({ _id: id }, { $set: patch })),
      get: async (id) => (await c.approvals.findOne({ _id: id })) ?? undefined,
    },
    appliers: platformAppliers(env),
  });
  const proofOf = new Map<string, string>(); // fixId → latest proofId

  const ports = stagePorts(
    {
      ...demoPorts,
      impacts: (changeId) => c.impacts.find({ changeId }).toArray(),
      async prove(fix) {
        const proof = await demoPorts.prove(fix);
        proofOf.set(fix._id, proof._id);
        return proof;
      },
      async apply(fix, decision) {
        const proofId = proofOf.get(fix._id) ?? "unknown";
        const { applied } = await approver.decide({ fix, proofId, decision: "approved", by: decision.by ?? "in-app", channel: "app" });
        return { workflowId: fix.workflowId, applied: applied.every((r) => r.ok), detail: applied.map((r) => `${r.platform}: ${r.ok ? "ok" : r.detail}`).join("; ") };
      },
      async remember(fix) {
        // The flywheel: an approved fix becomes searchable for the next break.
        await rememberFix(fix, { fixes: c.fixes, embedder, timeoutMs: 10_000 }).catch((err: Error) =>
          opts.log("warn", "fix not remembered yet", { fixId: fix._id, error: err.message }),
        );
      },
    },
    { write: async (coll, doc) => void (await db.collection<{ _id: string }>(coll).replaceOne({ _id: doc._id }, doc, { upsert: true })) },
  );

  const checkpointer = await openCheckpointer(opts.uri, opts.dbName);
  const orchestrator = createOrchestrator({ analyze: (change) => analyzeChange(db, change), agent: createAgent(ports, checkpointer.checkpointer), log: opts.log });

  const results = (r: SimilarResult) =>
    r.hits.map((h) => ({ ...h.fix, score: h.score, scoreDetails: { label: h.label, ranks: h.ranks, fused: h.fused, method: r.method } }));

  const services: Services = {
    search: async (q) => results(await similar({ message: q, ...(/\w\.\w/.test(q) && { fieldPath: q }) }, { fixes: c.fixes, embedder })),
    async failureMatches(id) {
      const failure = await c.failures.findOne({ _id: id });
      if (!failure) throw new HttpError(404, `no failure ${id}`);
      return results(await similar(failure, { fixes: c.fixes, embedder }));
    },
    approvals: () => c.approvals.find().sort({ decidedAt: -1 }).toArray(),
    async approve({ proofId, by }) {
      const changeId = await orchestrator.changeForProof(proofId);
      if (!changeId) throw new HttpError(404, `no incident is waiting on proof ${proofId}`);
      await orchestrator.decide(changeId, { approved: true, by });
      const approval = await c.approvals.find({ proofId }).sort({ decidedAt: -1 }).limit(1).next();
      if (!approval) throw new HttpError(500, "approval was not recorded");
      return approval;
    },
    incident: (changeId) => orchestrator.incident(changeId),
    decide: (changeId, decision) => orchestrator.decide(changeId, decision),
  };
  return { orchestrator, services, close: checkpointer.close };
}
