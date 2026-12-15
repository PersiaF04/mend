// The closer (#658): the repeat break is fixed from memory with no one tapping Approve,
// only when the match is close, the fix was approved and never undone, and the proof
// on this automation's own runs is fully green. Every other path asks a person.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Failure, Fix, Proof } from "../core/types.ts";
import { autoFix, type AutoFixDeps, type AutoFixEvent, type Candidate } from "./autofix.ts";
import { historyOf } from "./autofix-policy.ts";

const at = new Date("2026-12-15T21:30:00Z");
const failure: Failure = {
  _id: "f-2", workspaceId: "ws-northlight", runId: "run-2", workflowId: "wf-bloom", client: "Bloom Dental", platform: "n8n",
  node: "Map invoice to deal", kind: "error", message: "invoice.subscription is undefined", fieldPath: "invoice.subscription", occurredAt: at,
};
const past = (id: string): Fix => ({
  _id: id, workflowId: "wf-acme", kind: "structural", summary: "Read invoice.parent", searchText: "invoice.subscription",
  patches: [{ node: "Map invoice to deal", before: "a", after: "b" }], createdAt: at, approvedBy: "persia", approvedAt: at,
});
const proofOf = (fix: Fix, n: number, failed = 0): Proof => ({
  _id: `proof-${fix._id}`, fixId: fix._id, workflowId: fix.workflowId, mode: "offline", createdAt: at,
  runs: Array.from({ length: n }, (_, i) => ({ runId: `r${i}`, passed: i >= failed, checks: [] })),
  passed: n - failed, failed, verdict: failed ? "red" : "green",
});

function world(o: { score?: number; failed?: number; rolledBack?: string[]; candidates?: Fix[]; vendor?: string; memory?: Candidate["memory"] } = {}) {
  const [events, applied, audits, notes]: [AutoFixEvent[], Fix[], string[], string[]] = [[], [], [], []];
  const deps: AutoFixDeps = {
    settings: { enabled: true, threshold: 0.85 },
    candidates: async () => (o.candidates ?? [past("fix-1")]).map((fix) => ({ fix, score: o.score ?? 0.93, ...(o.memory && { memory: o.memory }) })),
    history: async (id) => historyOf([{ decision: "approved", ...(o.rolledBack?.includes(id) && { rolledBackAt: at }) }]),
    gateFacts: async () => ({ fixVendor: "stripe", failureVendor: o.vendor ?? "stripe", personApproval: { by: "Persia", at } }),
    prove: async (fix) => proofOf(fix, 50, o.failed),
    apply: async (fix) => (applied.push(fix), { approvalId: "ap-auto", ok: true }),
    audit: async (line) => void audits.push(line),
    notify: async (text) => void notes.push(text),
    emit: async (e) => void events.push(e),
    now: () => at,
  };
  return { deps, events, applied, audits, notes };
}

test("a close match to an approved fix, 50/50 proven, is applied with no one tapping Approve", async () => {
  const w = world();
  assert.equal((await autoFix(failure, w.deps)).status, "auto-applied");
  assert.deepEqual(w.events.map((e) => e.step), ["matched", "proving", "auto-applied"]);
  assert.equal(w.applied[0]?._id, "fix-1@wf-bloom");
  assert.equal(w.applied[0]?.workflowId, "wf-bloom", "proved and applied on this automation");
  assert.equal(w.applied[0]?.approvedBy, undefined);
  assert.deepEqual(w.audits, ["Mend fixed (matched #fix-1, score 0.93, 50/50 proven)"]);
  assert.match(w.notes[0]!, /^Mend fixed Bloom Dental · Map invoice to deal on its own/);
  const done = w.events[2]!;
  assert.deepEqual([done.message, done.approvalId, done.proof, done.workspaceId], ["Seen this before. Fixed, here's the proof.", "ap-auto", { proofId: "proof-fix-1@wf-bloom", passed: 50, total: 50 }, "ws-northlight"]);
  assert.deepEqual([done.gate, done.autoApply, done.blockedBy], [{
    sameVendor: true, sameFieldSignature: true, priorFixApprovedBy: "Persia", priorFixApprovedAt: at.toISOString(), proofOnThisWorkflow: "50/50", undoReady: true,
  }, true, []]);
});

test("any closed gate check (#729) means no auto-apply: a person decides, with the gate on the event", async () => {
  const w = world({ vendor: "hubspot" });
  const out = await autoFix(failure, w.deps);
  assert.equal(out.status, "needs-person");
  assert.match(out.reason, /safety gate is closed \(sameVendor\)/);
  const last = w.events.at(-1)!;
  assert.deepEqual([last.step, last.gate?.sameVendor, last.autoApply, last.blockedBy], ["needs-person", false, false, ["sameVendor"]]);
  assert.equal(w.applied.length + w.audits.length, 0);
});

test("a below-threshold match asks a person and applies nothing", async () => {
  const w = world({ score: 0.7 });
  assert.equal((await autoFix(failure, w.deps)).status, "needs-person");
  assert.deepEqual(w.events.map((e) => e.step), ["needs-person"]);
  assert.match(w.events[0]!.reason!, /below 0\.85/);
  assert.equal(w.applied.length, 0);
});

test("an incomplete proof (49/50) asks a person and applies nothing", async () => {
  const w = world({ failed: 1 });
  assert.equal((await autoFix(failure, w.deps)).status, "needs-person");
  assert.deepEqual(w.events.map((e) => e.step), ["matched", "proving", "needs-person"]);
  assert.deepEqual(w.events[2]!.proof, { proofId: "proof-fix-1@wf-bloom", passed: 49, total: 50 });
  assert.deepEqual([w.events[2]!.gate?.proofOnThisWorkflow, w.events[2]!.blockedBy], ["49/50", ["proofOnThisWorkflow"]]);
  assert.equal(w.applied.length + w.audits.length, 0);
});

test("a rolled-back fix is never reused: the next clean match is, or a person decides", async () => {
  const only = world({ rolledBack: ["fix-1"] });
  assert.equal((await autoFix(failure, only.deps)).status, "needs-person");
  assert.match(only.events[0]!.reason!, /rolled back/);
  assert.equal(only.applied.length, 0);

  const two = world({ rolledBack: ["fix-1"], candidates: [past("fix-1"), past("fix-2")] });
  await autoFix(failure, two.deps);
  assert.deepEqual(two.applied.map((f) => f._id), ["fix-2@wf-bloom"]);
});

test("with the policy off nothing is matched, emitted or applied", async () => {
  const w = world();
  w.deps.settings = { enabled: false, threshold: 0.85 };
  assert.equal((await autoFix(failure, w.deps)).status, "needs-person");
  assert.equal(w.events.length + w.applied.length, 0);
});

test("the memory query's method and measured ms ride every event after the match; unmeasured stays absent (#798)", async () => {
  const w = world({ memory: { method: "rankFusion", queryMs: 182 } });
  await autoFix(failure, w.deps);
  assert.deepEqual(w.events.map((e) => [e.step, e.method, e.queryMs]), [["matched", "rankFusion", 182], ["proving", "rankFusion", 182], ["auto-applied", "rankFusion", 182]]);
  const bare = world();
  await autoFix(failure, bare.deps);
  assert.ok(bare.events.every((e) => !("queryMs" in e) && !("method" in e)), "no stopwatch guess when similar() was not timed");
});
