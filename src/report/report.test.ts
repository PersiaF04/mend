import { test } from "node:test";
import assert from "node:assert/strict";
import type { Approval, Failure, Fix, Impact, Proof, Run, Workflow } from "../core/types.ts";
import { buildReport, type ReportData } from "./report.ts";

const day = (d: number, h = 9) => new Date(Date.UTC(2026, 11, d, h));
const wf = (id: string, client: string): Workflow => ({ _id: id, platform: "n8n", externalId: id, client, name: `Send invoice (${id})`, version: 1, vendors: ["stripe"], fieldPaths: ["invoice.subscription"], nodes: [] });
const run = (i: number, workflowId: string, client: string): Run => ({ _id: `run-${workflowId}-${i}`, workflowId, client, platform: "n8n", startedAt: day(1 + (i % 10)), status: "success", steps: [] });
const impact = (workflowId: string, client: string, at: Date): Impact => ({ _id: `imp-${workflowId}`, changeId: "chg-basil", workflowId, client, platform: "n8n", node: "Stripe", fieldPath: "invoice.subscription", severity: "medium", detectedAt: at });
const failure = (workflowId: string, client: string, at: Date, kind: Failure["kind"] = "error"): Failure => ({ _id: `f-${workflowId}-${at.getTime()}`, runId: "r", workflowId, client, platform: "n8n", node: "Stripe", kind, message: "Cannot read invoice.subscription", occurredAt: at });

function world(): ReportData {
  const fix: Fix = { _id: "fix-1", workflowId: "wf-a1", kind: "structural", summary: "Read the subscription from invoice.parent", searchText: "invoice.subscription", patches: [{ node: "Stripe", before: "a", after: "b" }], createdAt: day(12) };
  const naive: Fix = { ...fix, _id: "fix-0", kind: "naive" };
  const proof: Proof = { _id: "proof-1", fixId: "fix-1", workflowId: "wf-a1", mode: "live", runs: Array.from({ length: 50 }, (_, i) => ({ runId: `r${i}`, passed: true, checks: [] })), passed: 50, failed: 0, verdict: "green", createdAt: day(12) };
  const red: Proof = { ...proof, _id: "proof-0", fixId: "fix-0", passed: 41, failed: 9, verdict: "red" };
  const approvals: Approval[] = [
    { _id: "ap-1", fixId: "fix-1", proofId: "proof-1", decision: "approved", by: "Persia", channel: "slack", decidedAt: day(12, 10) },
    { _id: "ap-0", fixId: "fix-0", proofId: "proof-0", decision: "approved", by: "Persia", channel: "app", decidedAt: day(12, 10) },
  ];
  return {
    workflows: [wf("wf-a1", "Acme Gym"), wf("wf-a2", "Acme Gym"), wf("wf-b1", "Basil Bakery")],
    runs: [...Array.from({ length: 30 }, (_, i) => run(i, "wf-a1", "Acme Gym")), ...Array.from({ length: 20 }, (_, i) => run(i, "wf-b1", "Basil Bakery"))],
    impacts: [impact("wf-a1", "Acme Gym", day(11)), impact("wf-a2", "Acme Gym", day(11)), impact("wf-b1", "Basil Bakery", day(11, 12))],
    failures: [failure("wf-a1", "Acme Gym", day(11, 11), "silent-wrong-data"), failure("wf-b1", "Basil Bakery", day(11, 10))],
    fixes: [fix, naive],
    proofs: [proof, red],
    approvals,
  };
}

test("counts what Mend watched across every client", () => {
  const r = buildReport(world());
  assert.equal(r.workflowsWatched, 3);
  assert.equal(r.runsWatched, 50);
  assert.equal(r.breaksCaughtBefore, 2); // wf-a1 and wf-a2 flagged before any failure
  assert.equal(r.breaksAfter, 1); // wf-b1 failed at 10:00, flagged at 12:00
  assert.equal(r.silentBreaksCaught, 1);
  assert.equal(r.badRecordsAfterFix, 0);
  assert.deepEqual(r.from, day(1));
});

test("lists only fixes with a green proof and an approval", () => {
  const [only, ...rest] = buildReport(world()).fixesProven;
  assert.equal(rest.length, 0);
  assert.equal(only?.replayed, 50);
  assert.equal(only?.passed, 50);
  assert.equal(only?.approvedBy, "Persia");
});

test("scopes to one client", () => {
  const r = buildReport(world(), "Basil Bakery");
  assert.equal(r.client, "Basil Bakery");
  assert.equal(r.runsWatched, 20);
  assert.equal(r.fixesProven.length, 0);
  assert.equal(r.breaksCaughtBefore, 0);
});

test("a failure after the fix went live breaks the zero", () => {
  const data = world();
  data.failures.push(failure("wf-a1", "Acme Gym", day(13)));
  assert.equal(buildReport(data).badRecordsAfterFix, 1);
});
