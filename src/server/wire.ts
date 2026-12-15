/**
 * Production wiring: the agent's ports over Atlas and the landed lanes, the
 * orchestrator, and the HTTP services. Anything not landed stays on demoPorts.
 */
import type { Db } from "mongodb";
import { FakeVoyage } from "../adapters/fakes.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { createAgent } from "../agent/agent.ts";
import { openCheckpointer } from "../agent/default.ts";
import { demoPorts, isDemoChange } from "../agent/demo-ports.ts";
import { livePorts } from "../agent/live-ports.ts";
import { platformAppliers } from "../approve/appliers.ts";
import { makeApprover, type DecideInput } from "../approve/approve.ts";
import { mongoNonces } from "../approve/phoneLink.ts";
import { phoneApprover } from "./phone.ts";
import { collections, COLLECTIONS } from "../core/db.ts";
import { resetDemo } from "../demo/reset.ts";
import type { Fix, Impact, Investigation, Proof, VendorChange } from "../core/types.ts";
import { analyzeChange, blastRadius } from "../impact/analyze.ts";
import { rememberFix } from "../memory/remember.ts";
import { interactivityHandler } from "../notify/slack/interactivity.ts";
import { similar, toMatches, type Embedder, type SimilarResult } from "../memory/similar.ts";
import type { Logger } from "./log.ts";
import { createOrchestrator, mongoIncidents, stagePorts, UnknownIncident } from "./orchestrator.ts";
import { inputsFrom, proposeFix, proveFix } from "./proofs.ts";
import { incidentGate } from "./autofix.ts";
import { secondBreak } from "./second.ts";
import { HttpError, type Services } from "./routes.ts";
import { workspaceScope } from "./scope.ts";
import { inIncident, readStageTimings, startIncidentTimings, timedPorts, timeStage } from "../obs/stages.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { approvalMessage } from "../notify/slack/message.ts";
import { postToSlack } from "../notify/slack/post.ts";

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
  /** Reuse only an approved, not rolled back fix of the break's own workspace and vendor (#707); unstamped docs are the demo's (#291). */
  const eligible = (f: { workspaceId?: string; vendor?: string } | null) => ({ workspaceId: f?.workspaceId ?? DEMO_WORKSPACE_ID, ...(f?.vendor && { vendor: f.vendor }) });
  // The flywheel: an approved fix becomes searchable for the next break, under its change's vendor (#707).
  /** Whose API the fix is for: its own, its change's, else its workflow's first vendor (an HTTP-proposed fix has no change). */
  const vendorOf = async (fix: Fix) =>
    fix.vendor ?? (fix.changeId ? (await c.vendorChanges.findOne({ _id: fix.changeId }))?.vendor : undefined)
    ?? (await c.workflows.findOne({ _id: fix.workflowId }, { projection: { vendors: 1 } }))?.vendors[0];
  const remember = async (fix: Fix) => {
    const vendor = await vendorOf(fix).catch(() => undefined);
    try {
      // rememberFix polls until Atlas Search and Vector Search both return the fix (eventually consistent).
      const { fix: stored, waitedMs } = await rememberFix({ ...fix, ...(vendor && { vendor }) }, { fixes: c.fixes, embedder, timeoutMs: 10_000 });
      // Only then the stage says "memory indexed ✓" (#707): a `memory_indexed` event on /api/events.
      const at = new Date();
      await db.collection<{ _id: string; kind: string } & Record<string, unknown>>(COLLECTIONS.stageEvents).insertOne({
        _id: `memory-indexed-${stored._id}-${at.getTime()}`, kind: "memory_indexed", workspaceId: stored.workspaceId,
        fixId: stored._id, workflowId: stored.workflowId, changeId: stored.changeId ?? null, vendor: stored.vendor ?? null, waitedMs, at,
      });
    } catch (err) {
      opts.log("warn", "fix not remembered yet", { fixId: fix._id, error: (err as Error).message });
    }
  };

  const changeOf = new Map<string, string>(); // investigationId → changeId
  /** Fix memory for the incident: the "matches 2 past breaks" beat, one `matches` doc per hit. */
  async function memoryMatches(inv: Investigation): Promise<Fix[]> {
    const failure = inv.failureId ? await c.failures.findOne({ _id: inv.failureId }) : null;
    const query = failure ?? { message: `${inv.question} ${inv.answer}`, fieldPath: /\b[a-z_]+(?:\.[a-z_]+)+\b/.exec(inv.question)?.[0] };
    try {
      const { hits } = await similar(query, { fixes: c.fixes, embedder, eligible: eligible(failure) });
      const docs = toMatches(hits, { investigationId: inv._id, failureId: inv.failureId, changeId: changeOf.get(inv._id) });
      if (docs.length) await c.matches.bulkWrite(docs.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })));
      return hits.map((h) => h.fix);
    } catch (err) {
      // No search indexes (plain mongod) or Voyage down: the incident still runs, unmatched.
      opts.log("warn", "fix memory unavailable", { investigationId: inv._id, error: (err as Error).message });
      return [];
    }
  }

  // The recorded Basil world for the storyline; Atlas-backed ports for any other change, e.g. the live stage vendor (#637).
  const live = livePorts(db, demoPorts, isDemoChange);
  const ports = stagePorts(
    {
      ...live,
      impacts: (changeId) => c.impacts.find({ changeId }).toArray(),
      async investigate(changeId, impacts) {
        const inv = await live.investigate(changeId, impacts);
        changeOf.set(inv._id, changeId);
        return inv;
      },
      similar: memoryMatches,
      // One path records every decision and applies only approved ones: src/approve (#157).
      async decide(fix, proof, d) {
        const { approval, applied } = await approver.decide({ fix, proofId: proof._id, decision: d.decision, by: d.by, channel: d.channel });
        const ok = approval.decision === "approved" && applied.every((r) => r.ok);
        return { workflowId: fix.workflowId, applied: ok, approvalId: approval._id, detail: applied.map((r) => `${r.platform}: ${r.ok ? "ok" : r.detail}`).join("; ") };
      },
      remember: (fix) => remember(fix),
    },
    { write: async (coll, doc) => void (await db.collection<{ _id: string }>(coll).replaceOne({ _id: doc._id }, doc, { upsert: true })) },
  );

  const checkpointer = await openCheckpointer(opts.uri, opts.dbName);
  // The approval card goes to Slack once the incident is parked with a fix and its proof (#637); Approve lands on /api/slack/interactions.
  const onParked = async (change: VendorChange, impacts: Impact[], incident: { state?: unknown }) => {
    const { fix, proof } = (incident.state ?? {}) as { fix?: Fix; proof?: Proof };
    const channel = env.MEND_SLACK_CHANNEL;
    if (!channel || !fix || !proof || !impacts[0]) return;
    const failure = { client: impacts[0].client, platform: impacts[0].platform, node: impacts[0].node, message: change.title };
    const msg = approvalMessage({ failure, fix, proof: { passed: proof.passed, failed: proof.failed, _id: proof._id }, reach: blastRadius(impacts) });
    const sent = await postToSlack({ channel, ...msg }, { env, log: (l) => opts.log("info", l) });
    opts.log("info", "approval request posted", { changeId: change._id, proofId: proof._id, status: sent.status });
  };
  // Stage timings (#538): impact, then the agent's investigate → approve, recorded against the change in the background.
  const timed = createOrchestrator({
    analyze: (change) => timeStage("impact", () => analyzeChange(db, change), change._id, db),
    agent: createAgent(timedPorts(ports), checkpointer.checkpointer, checkpointer.claims), log: opts.log, incidents: mongoIncidents(db), onParked,
  });
  const orchestrator: typeof timed = {
    ...timed,
    onChange: async (change) => (await startIncidentTimings(db, change._id), inIncident(db, change._id, () => timed.onChange(change))),
    decide: (changeId, decision) => inIncident(db, changeId, () => timed.decide(changeId, decision)),
  };

  const results = (r: SimilarResult) =>
    r.hits.map((h) => ({ ...h.fix, score: h.score, scoreDetails: { ...h.scoreDetails, method: r.method } }));

  const services: Services = {
    // A session sees only its own workspace's fixes; an unstamped fix is the demo's (#291).
    search: async (q, ws) => results(await similar({ message: q, ...(/\w\.\w/.test(q) && { fieldPath: q }) }, { fixes: c.fixes, embedder }))
      .filter((f) => ws === undefined || (f.workspaceId ?? DEMO_WORKSPACE_ID) === ws),
    async failureMatches(id, ws) {
      const failure = await c.failures.findOne({ _id: id, ...workspaceScope(ws) });
      if (!failure) throw new HttpError(404, `no failure ${id}`);
      return results(await similar(failure, { fixes: c.fixes, embedder, eligible: eligible(failure) }));
    },
    async prove({ workflowId, fix: kind }) {
      // Stamped with the workflow's workspace, so the proof and its approval are scoped too (#291).
      const ws = (await c.workflows.findOne({ _id: workflowId }, { projection: { workspaceId: 1 } }))?.workspaceId;
      const fix = proposeFix(workflowId, kind, new Date(), ws);
      // In Atlas, not memory: the approve request may land on another instance (#88, #292).
      await c.proposedFixes.replaceOne({ _id: fix._id }, fix, { upsert: true });
      const proof = proveFix(fix, inputsFrom(await c.runs.find({ workflowId }).sort({ startedAt: 1 }).toArray()));
      const { total: _t, red: _r, ...doc } = proof;
      await c.proofs.replaceOne({ _id: doc._id }, doc, { upsert: true }); // → "proved" over SSE
      return proof;
    },
    approvals: (ws) => c.approvals.find(workspaceScope(ws)).sort({ decidedAt: -1 }).toArray(),
    async approve({ proofId, by, channel = "app" }) {
      // A parked incident waiting on this proof resumes; it records the approval itself.
      const changeId = await orchestrator.changeForProof(proofId);
      if (changeId) {
        await orchestrator.decide(changeId, { decision: "approved", by, channel });
        const approval = await c.approvals.find({ proofId }).sort({ decidedAt: -1 }).limit(1).next();
        if (!approval) throw new HttpError(500, "approval was not recorded");
        return approval;
      }
      // Otherwise a proof made over HTTP: only a green one can be approved.
      const proof = await c.proofs.findOne({ _id: proofId });
      if (!proof) throw new HttpError(404, `no proof ${proofId}`);
      if (proof.verdict !== "green") throw new HttpError(409, "only a green proof can be approved");
      const fix = (await c.proposedFixes.findOne({ _id: proof.fixId })) ?? (await c.fixes.findOne({ _id: proof.fixId }));
      if (!fix) throw new HttpError(404, `no fix ${proof.fixId}`);
      const { approval, applied } = await approver.decide({ fix, proofId, decision: "approved", by, channel });
      await remember({ ...fix, approvedBy: by, approvedAt: approval.decidedAt });
      await c.proposedFixes.deleteOne({ _id: fix._id });
      return { ...approval, applied };
    },
    secondBreak: () => secondBreak(db),
    async demoReset() {
      return resetDemo(db, embedder);
    },
    // The auto-fix gate (#729) and the stage timings (#538) ride on the incident.
    incident: async (changeId, ws) => {
      // Another workspace's incident answers like an unknown one (#291); an unstamped incident is the demo's.
      if (ws !== undefined && !(await db.collection<{ _id: string }>(COLLECTIONS.incidents).findOne({ _id: changeId, ...workspaceScope(ws) }, { projection: { _id: 1 } }))) {
        throw new UnknownIncident(`no incident for change ${changeId}`);
      }
      return {
        ...((await orchestrator.incident(changeId)) as object), ...(await incidentGate(db, changeId, ws)),
        stageTimings: await readStageTimings(db, changeId).catch(() => ({ stages: [] })),
      };
    },
    decide: (changeId, decision) => orchestrator.decide(changeId, decision),
    // Phone approve with a signed link (#299). Closed (501) until MEND_PHONE_LINK_KEY is set.
    ...(env.MEND_PHONE_LINK_KEY && {
      phoneApprove: phoneApprover({ key: env.MEND_PHONE_LINK_KEY, nonces: mongoNonces(db), approve: (i) => services.approve!(i) }),
    }),
    // Slack's Approve/Reject buttons (#299). Closed (501) until SLACK_SIGNING_SECRET is set.
    ...(env.SLACK_SIGNING_SECRET && {
      slackInteractions: interactivityHandler({
        secret: env.SLACK_SIGNING_SECRET,
        approvers: (env.MEND_SLACK_APPROVERS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
        once: mongoNonces(db),
        getProof: async (id) => (await c.proofs.findOne({ _id: id })) ?? undefined,
        // A remembered fix, or the one a parked incident is waiting on.
        async getFix(id) {
          const known = await c.fixes.findOne({ _id: id });
          if (known) return known;
          const proof = await c.proofs.findOne({ fixId: id });
          const changeId = proof && (await orchestrator.changeForProof(proof._id));
          const fix = changeId ? ((await orchestrator.incident(changeId)).state as { fix?: Fix } | undefined)?.fix : undefined;
          return fix?._id === id ? fix : undefined;
        },
        // A parked incident resumes (it records the approval); otherwise the approver decides directly.
        approver: {
          async decide(input: DecideInput) {
            const changeId = await orchestrator.changeForProof(input.proofId);
            if (changeId) return orchestrator.decide(changeId, { decision: input.decision, by: input.by, channel: "slack" });
            return approver.decide(input);
          },
        },
      }),
    }),
  };
  return { orchestrator, services, close: checkpointer.close };
}
