/**
 * The auto-fix path over Atlas (#658): fix memory (`similar`, Atlas Search + Vector Search,
 * Voyage embeddings), the replay proof on this automation's recorded runs, the approver,
 * the audit log, Slack, and `autofix_events` for the live UI.
 */
import type { Db } from "mongodb";
import { platformAppliers } from "../approve/appliers.ts";
import { autoFix, type AutoFixDeps, type Candidate, type MemoryTiming } from "../approve/autofix.ts";
import { historyOf, loadAutoFix } from "../approve/autofix-policy.ts";
import { makeApprover } from "../approve/approve.ts";
import { collections } from "../core/db.ts";
import type { Failure } from "../core/types.ts";
import { failureQuery, similar, type Embedder } from "../memory/similar.ts";
import { loadSettings } from "../notify/settings.ts";
import { postToSlack } from "../notify/slack/post.ts";
import { tryRecordAudit } from "../product/audit.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { inputsFrom, proveFix } from "./proofs.ts";
import { workspaceScope } from "./scope.ts";

const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0) / (Math.hypot(...a) * Math.hypot(...b) || 1);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Atlas Vector Search's cosine score, (1 + cos) / 2, of the break against each remembered fix; best first. */
export async function scoredMatches(failure: Failure, deps: { db: Db; embedder: Embedder }): Promise<Candidate[]> {
  const c = collections(deps.db);
  // The memory query's own wall time, measured here on the server (#798): the stage shows it, never an estimate.
  const t0 = performance.now();
  const { hits, method } = await similar(failure, { fixes: c.fixes, embedder: deps.embedder });
  const memory: MemoryTiming = { method, queryMs: Math.round(performance.now() - t0) };
  if (!hits.length) return [];
  const [query] = await deps.embedder.embed([failureQuery(failure)], "query").catch(() => [undefined]);
  const stored = await c.fixes.find({ _id: { $in: hits.map((h) => h.fix._id) } }, { projection: { embedding: 1 } }).toArray();
  const vectors = new Map(stored.map((f) => [f._id, f.embedding]));
  return hits.map((h) => {
    const v = vectors.get(h.fix._id);
    return { fix: h.fix, score: query && v ? (1 + cosine(query, v)) / 2 : 0, memory };
  }).sort((a, b) => b.score - a.score);
}

/** One approver over Atlas; `rollback` stamps rolledBackAt, so the policy never reuses an undone fix. */
export function atlasApprover(db: Db, env: NodeJS.ProcessEnv) {
  const c = collections(db);
  return makeApprover({
    store: {
      insert: async (a) => void (await c.approvals.insertOne(a)),
      update: async (id, patch) => void (await c.approvals.updateOne({ _id: id }, { $set: patch })),
      get: async (id) => (await c.approvals.findOne({ _id: id })) ?? undefined,
    },
    appliers: platformAppliers(env),
  });
}

export async function atlasAutoFix(failure: Failure, opts: { db: Db; embedder: Embedder; env?: NodeJS.ProcessEnv }): Promise<AutoFixDeps> {
  const { db, embedder } = opts;
  const env = opts.env ?? process.env;
  const c = collections(db);
  const ws = failure.workspaceId ?? DEMO_WORKSPACE_ID;
  const approver = atlasApprover(db, env);
  return {
    settings: await loadAutoFix(db, ws),
    candidates: (f) => scoredMatches(f, { db, embedder }),
    // The root fix and every copy of it: one undo anywhere blocks reuse everywhere.
    async history(fixId) {
      const root = fixId.split("@")[0]!;
      return historyOf(await c.approvals.find({ $or: [{ fixId: root }, { fixId: { $regex: `^${escape(root)}@` } }] }).toArray());
    },
    async gateFacts(matched, f) {
      const vendorOf = async (d: { vendor?: string; changeId?: string }) => d.vendor ?? (d.changeId ? (await c.vendorChanges.findOne({ _id: d.changeId }))?.vendor : undefined);
      const person = await c.approvals.find({ fixId: matched._id.split("@")[0]!, decision: "approved", by: { $ne: "mend" }, channel: { $ne: "auto" } }).sort({ decidedAt: -1 }).limit(1).next();
      return {
        fixVendor: await vendorOf(matched), failureVendor: await vendorOf(f),
        personApproval: person ? { by: person.by, at: person.decidedAt } : null,
      };
    },
    async prove(fix) {
      const { total: _t, red: _r, ...proof } = proveFix(fix, inputsFrom(await c.runs.find({ workflowId: fix.workflowId }).sort({ startedAt: 1 }).toArray()));
      await c.proofs.replaceOne({ _id: proof._id }, proof, { upsert: true }); // → "proved" over SSE
      return proof;
    },
    async apply(fix, proof) {
      await c.proposedFixes.replaceOne({ _id: fix._id }, fix, { upsert: true }); // undo reads the fix from here
      const { approval, applied } = await approver.decide({ fix, proofId: proof._id, decision: "approved", by: "mend", channel: "auto" });
      return { approvalId: approval._id, ok: applied.every((r) => r.ok), detail: applied.filter((r) => !r.ok).map((r) => `${r.platform}: ${r.detail}`).join("; ") };
    },
    async audit(line, a) {
      await tryRecordAudit(db, {
        workspaceId: ws, actor: "mend", action: "apply", target: { type: "fix", id: a.fix._id },
        detail: { text: line, auto: true, approvalId: a.approvalId, matchedFixId: a.matchedFixId, score: a.score, proofId: a.proof._id, passed: a.proof.passed, total: a.proof.runs.length, failureId: a.failure._id },
      });
    },
    async notify(text, approvalId) {
      const channel = (await loadSettings(db, ws)).slackChannel ?? env.MEND_SLACK_CHANNEL;
      if (!channel) return;
      const undo = `${(env.MEND_PUBLIC_URL ?? "").replace(/\/$/, "")}/activity?undo=${encodeURIComponent(approvalId)}`;
      await postToSlack({
        channel, text: `${text} Undo: ${undo}`,
        blocks: [
          { type: "section", text: { type: "mrkdwn", text: `:white_check_mark: ${text}` } },
          { type: "actions", block_id: `autofix:${approvalId}`, elements: [{ type: "button", text: { type: "plain_text", text: "Undo" }, url: undo, action_id: "mend_autofix_undo", value: approvalId }] },
        ],
      }, { env });
    },
    emit: async ({ _id, ...e }) => void (await c.autofixEvents.replaceOne({ _id }, e, { upsert: true })),
  };
}

/** The latest safety gate for an incident (#729), scoped to the caller's workspace (#291); {} until there is one. */
export async function incidentGate(db: Db, changeId: string, ws?: string) {
  const e = await collections(db).autofixEvents.find({ changeId, gate: { $exists: true }, ...workspaceScope(ws) }).sort({ at: -1 }).limit(1).next();
  if (!e) return {};
  const decision = { gate: e.gate, autoApply: e.autoApply, blockedBy: e.blockedBy };
  return { ...decision, autofix: { step: e.step, failureId: e.failureId, approvalId: e.approvalId, ...decision } };
}

/** Runs the policy for one stored failure; never throws, so a break is still recorded for a person. */
export async function autoFixFailure(failure: Failure, opts: { db: Db; embedder: Embedder; env?: NodeJS.ProcessEnv; log?: (msg: string, e: unknown) => void }) {
  try {
    return await autoFix(failure, await atlasAutoFix(failure, opts));
  } catch (err) {
    opts.log?.("auto-fix failed; a person decides", err);
    return { status: "needs-person" as const, reason: (err as Error).message };
  }
}
