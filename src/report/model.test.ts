import { test } from "node:test";
import assert from "node:assert/strict";
import type { Approval, Failure, Run, Workflow } from "../core/types.ts";
import { buildMonthReport, monthOf, monthRange, ReportModelSchema } from "./model.ts";
import type { ReportData } from "./report.ts";

const at = (m: number, d: number) => new Date(Date.UTC(2026, m - 1, d, 9));
const wf: Workflow = { _id: "wf-a", platform: "n8n", externalId: "1", client: "Acme Gym", name: "Send invoice", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] };
const run = (m: number, d: number): Run => ({ _id: `r-${m}-${d}`, workflowId: "wf-a", client: "Acme Gym", platform: "n8n", startedAt: at(m, d), status: "success", steps: [] });
const bad = (m: number, d: number): Failure => ({ _id: `f-${m}-${d}`, runId: "r", workflowId: "wf-a", client: "Acme Gym", platform: "n8n", node: "Stripe", kind: "error", message: "x", occurredAt: at(m, d) });
const approval: Approval = { _id: "ap", fixId: "fix", proofId: "pr", decision: "approved", by: "Priya", channel: "slack", decidedAt: at(11, 20) };

const data = (): ReportData => ({
  workflows: [wf],
  runs: [run(11, 3), run(11, 25), run(12, 1), run(12, 2), run(12, 31)],
  impacts: [],
  failures: [bad(11, 10), bad(12, 5)],
  fixes: [{ _id: "fix", workflowId: "wf-a", kind: "structural", summary: "Read invoice.parent", searchText: "", patches: [], createdAt: at(11, 19) }],
  proofs: [{ _id: "pr", fixId: "fix", workflowId: "wf-a", mode: "live", runs: [], passed: 5, failed: 0, verdict: "green", createdAt: at(11, 19) }],
  approvals: [approval],
});

test("month ranges are UTC and half-open, and bad months are refused", () => {
  assert.deepEqual(monthRange("2026-12"), { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2027-01-01T00:00:00Z") });
  assert.equal(monthOf(new Date("2026-12-14T20:00:00Z")), "2026-12");
  assert.throws(() => monthRange("2026-13"));
  assert.throws(() => monthRange("26-1"));
});

test("a month report counts only that month, but older fixes still guard it", () => {
  const now = new Date("2026-12-14T20:00:00Z");
  const dec = buildMonthReport(data(), { _id: "cl-acme", name: "Acme Gym" }, "2026-12", now);
  assert.doesNotThrow(() => ReportModelSchema.parse(dec));
  assert.equal(dec.stats.runsWatched, 3);
  assert.equal(dec.stats.badRecordsAfterFix, 1, "the Dec 5 failure came after the Nov 20 fix");
  assert.deepEqual(dec.fixesProven, [], "the fix was approved in November");
  assert.equal(dec.generatedAt, now.toISOString());

  const nov = buildMonthReport(data(), { _id: "cl-acme", name: "Acme Gym" }, "2026-11", now);
  assert.equal(nov.stats.runsWatched, 2);
  assert.equal(nov.stats.badRecordsAfterFix, 0);
  assert.deepEqual(nov.fixesProven.map((f) => [f.approvedBy, f.approvedAt]), [["Priya", at(11, 20).toISOString()]]);
});
