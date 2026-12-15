// One-tap undo (#658): rolls the platform back, stamps rolledBackAt, emits `undone`, and
// the policy then refuses to reuse that fix, here or on any other automation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../adapters/fakes.ts";
import { collections } from "../core/db.ts";
import type { Failure, Fix } from "../core/types.ts";
import { DEMO_WORKSPACE_ID, ensureDemoWorkspace } from "../product/demo.ts";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";
import { atlasAutoFix } from "./autofix.ts";

const at = new Date("2026-12-15T21:30:00Z");
const fix: Fix = {
  _id: "fix-1@wf-bloom", workflowId: "wf-bloom", failureId: "f-2", kind: "structural", summary: "Read invoice.parent",
  searchText: "invoice.subscription", patches: [{ node: "Map invoice to deal", before: "a", after: "b" }], createdAt: at,
};
const failure = { _id: "f-2", runId: "r", workflowId: "wf-other", client: "Kite", platform: "n8n", node: "Map", kind: "error", message: "x", occurredAt: at } as Failure;

test("POST /api/autofix/:id/undo rolls back once, and the fix is never reused", { skip: !TEST_URI && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const p = await startProduct();
  try {
    await ensureDemoWorkspace(p.db, at);
    const c = collections(p.db);
    await c.fixes.insertOne({ ...fix, _id: "fix-1", workflowId: "wf-acme" });
    await c.approvals.insertMany([
      { _id: "ap-person", fixId: "fix-1", proofId: "proof-1", decision: "approved", by: "persia", channel: "app", decidedAt: at },
      { _id: "ap-auto", fixId: fix._id, proofId: "proof-2", decision: "approved", by: "mend", channel: "auto", decidedAt: at, appliedAt: at },
    ]);
    await c.proposedFixes.insertOne(fix);
    const deps = await atlasAutoFix(failure, { db: p.db, embedder: new FakeVoyage(), env: {} });
    assert.deepEqual(await deps.history("fix-1"), { approved: true, rejected: false, rolledBack: false });

    const demo = await cookieFor("demo", DEMO_WORKSPACE_ID);
    assert.equal((await p.call("POST", "/api/autofix/ap-person/undo", {}, demo)).status, 404, "only Mend's own auto-fixes");
    const undo = await p.call("POST", "/api/autofix/ap-auto/undo", {}, demo);
    assert.equal(undo.status, 200, JSON.stringify(undo.json));
    assert.equal(undo.json.undone, true);
    assert.ok((await c.approvals.findOne({ _id: "ap-auto" }))?.rolledBackAt);
    assert.equal((await c.autofixEvents.findOne({ _id: "autofix-f-2-undone" }))?.approvalId, "ap-auto");
    assert.equal((await p.call("POST", "/api/autofix/ap-auto/undo", {}, demo)).status, 409);

    // A rolled-back copy blocks the fix it came from, for every automation.
    assert.equal((await deps.history("fix-1")).rolledBack, true);
    assert.equal(await p.db.collection("audit_events").countDocuments({ "detail.approvalId": "ap-auto" }), 1);
  } finally {
    await p.close();
  }
});
