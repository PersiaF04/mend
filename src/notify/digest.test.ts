import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, collections } from "../core/db.ts";
import type { Approval, Failure, Impact, Proof } from "../core/types.ts";
import { digestWindow, loadDigest, summarize, type DigestInput } from "./digest.ts";

const TEST_URI = process.env.MONGODB_TEST_URI;
const now = new Date("2026-12-14T20:00:00Z");
const at = (h: number) => new Date(now.getTime() - h * 3_600_000);

const impact = (workflowId: string, client: string, changeId = "chg-stripe-basil"): Impact =>
  ({ _id: `imp-${workflowId}-${changeId}`, changeId, workflowId, client, platform: "n8n", node: "Map invoice", fieldPath: "invoice.subscription", severity: "high", detectedAt: at(2) });
const failure = (kind: Failure["kind"]): Failure =>
  ({ _id: `f-${kind}`, runId: "r-1", workflowId: "wf-acme", client: "Acme Gym", platform: "n8n", node: "Map invoice", kind, message: "no subscription id", occurredAt: at(3) });
const proof = (_id: string, fixId: string, verdict: Proof["verdict"]): Proof =>
  ({ _id, fixId, workflowId: "wf-acme", mode: "offline", runs: [{ runId: "r-1", passed: verdict === "green", checks: [] }, { runId: "r-2", passed: true, checks: [] }], passed: 1, failed: verdict === "green" ? 0 : 1, verdict, createdAt: at(1) });
const approval = (_id: string, decision: Approval["decision"], applied: boolean): Approval =>
  ({ _id, fixId: "fix-acme", proofId: "p-green", decision, by: "persia", channel: "slack", decidedAt: at(1), ...(applied ? { appliedAt: at(1) } : {}) });

const input: DigestInput = {
  impacts: [impact("wf-acme", "Acme Gym"), impact("wf-bloom", "Bloom Florist"), impact("wf-acme", "Acme Gym", "chg-hubspot")],
  failures: [failure("error"), failure("silent-wrong-data")],
  proofs: [proof("p-naive", "fix-naive", "red"), proof("p-green", "fix-acme", "green"), proof("p-green-2", "fix-acme", "green")],
  approvals: [approval("a-1", "approved", true), approval("a-2", "rejected", false)],
  changes: [{ _id: "chg-stripe-basil", vendor: "Stripe", title: "Basil removes invoice.subscription" }],
};

test("digestWindow is the last 24 hours or the last 7 days", () => {
  assert.equal(digestWindow("daily", now).from.toISOString(), "2026-12-13T20:00:00.000Z");
  assert.equal(digestWindow("weekly", now).from.toISOString(), "2026-12-07T20:00:00.000Z");
});

test("summarize counts changes caught, breaks, fixes proven and decisions", () => {
  const d = summarize("ws-northlight", at(168), now, input);
  assert.deepEqual(d.changes, [
    { changeId: "chg-stripe-basil", title: "Stripe: Basil removes invoice.subscription", workflows: 2, clients: ["Acme Gym", "Bloom Florist"] },
    { changeId: "chg-hubspot", title: "chg-hubspot", workflows: 1, clients: ["Acme Gym"] },
  ]);
  assert.deepEqual(
    [d.workflowsFlagged, d.breaks, d.silentBreaks, d.fixesProven, d.runsReplayed, d.approved, d.rejected, d.applied],
    [2, 1, 1, 1, 6, 1, 1, 1],
  );
});

test("loadDigest reads only this workspace's workflows inside the window", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(TEST_URI, `mend_digest_${Date.now()}`);
  try {
    const c = collections(db);
    const wf = (_id: string, workspaceId: string) => ({ _id, workspaceId, platform: "n8n" as const, externalId: _id, client: "x", name: _id, version: 1, vendors: [], fieldPaths: [], nodes: [] });
    await c.workflows.insertMany([wf("wf-acme", "ws-northlight"), wf("wf-bloom", "ws-northlight"), wf("wf-other", "ws-other")]);
    await c.fixes.insertOne({ _id: "fix-acme", workflowId: "wf-acme", kind: "structural", summary: "s", searchText: "s", patches: [{ node: "n", before: "a", after: "b" }], createdAt: at(2) });
    await c.impacts.insertMany([...input.impacts, impact("wf-other", "Elsewhere"), { ...impact("wf-bloom", "Bloom Florist", "chg-old"), detectedAt: at(400) }]);
    await c.failures.insertMany(input.failures);
    await c.proofs.insertMany(input.proofs.filter((p) => p.fixId === "fix-acme"));
    await c.approvals.insertMany([...input.approvals, { ...approval("a-other", "approved", true), fixId: "fix-other" }]);
    await c.vendorChanges.insertOne({ ...input.changes[0]!, version: "2025-03-31.basil", removedFieldPaths: [], changedFieldPaths: [], replacements: [], sourceUrl: "https://docs.stripe.com/changelog", publishedAt: at(500) });

    const d = await loadDigest(db, "ws-northlight", digestWindow("weekly", now));
    assert.deepEqual(d.changes.map((x) => [x.title, x.workflows]), [["Stripe: Basil removes invoice.subscription", 2], ["chg-hubspot", 1]]);
    assert.deepEqual([d.workflowsFlagged, d.breaks, d.fixesProven, d.approved, d.rejected], [2, 1, 1, 1, 1]);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
