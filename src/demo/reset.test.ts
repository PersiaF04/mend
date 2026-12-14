import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../adapters/fakes.ts";
import type { EmbeddingAdapter } from "../adapters/types.ts";
import { collections, connect } from "../core/db.ts";
import { DEMO_WORKFLOW_ID } from "../core/fixtures.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { confirmed, DEMO_SCOPE, resetDemo } from "./reset.ts";

test("demo:reset refuses without --yes", () => {
  assert.equal(confirmed(["node", "demo-reset.ts"]), false);
  assert.equal(confirmed(["node", "demo-reset.ts", "--yes"]), true);
});

test("the reset scope is the demo workspace or untagged docs, nothing else", () => {
  assert.deepEqual(DEMO_SCOPE.$or, [{ workspaceId: DEMO_WORKSPACE_ID }, { workspaceId: { $exists: false } }]);
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("reset restores the demo state, is idempotent and leaves other workspaces alone", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 120_000 }, async () => {
  const { client, db } = await connect(uri, `mend_reset_${Date.now()}`);
  let embedCalls = 0;
  const fake = new FakeVoyage();
  const counting: EmbeddingAdapter = { dimensions: 1024, embed: (t) => (embedCalls++, fake.embed(t)) };
  try {
    await resetDemo(db, counting, { searchWaitMs: 60_000 });
    const c = collections(db);
    // A rehearsal's leftovers, plus another agency's data that must survive.
    await c.approvals.insertMany([{ _id: "ap-stage", fixId: "f" }, { _id: "ap-other", fixId: "f", workspaceId: "ws-other" }] as never[]);
    await c.fixes.insertMany([{ _id: "fix-learned", workspaceId: DEMO_WORKSPACE_ID }, { _id: "fix-other", workspaceId: "ws-other" }] as never[]);
    await c.workflows.updateOne({ _id: DEMO_WORKFLOW_ID }, { $set: { version: 9 } });

    const r = await resetDemo(db, counting, { searchWaitMs: 60_000 });
    assert.deepEqual([r.workflows, r.runs, r.fixes], [23, 350, 2]);
    assert.equal(r.cleared >= 2, true);
    assert.equal(r.searchable, true, "the seeded fixes are searchable when the reset returns");
    assert.equal(embedCalls, 1, "the second reset reuses the stored embeddings");
    assert.equal(await c.runs.countDocuments(), 350, "no duplicate runs");
    assert.equal(await c.workflows.countDocuments({ workspaceId: DEMO_WORKSPACE_ID, fieldPaths: "invoice.subscription" }), 7);
    assert.deepEqual((await c.approvals.find().toArray()).map((a) => a._id), ["ap-other"]);
    assert.equal(await c.fixes.findOne({ _id: "fix-learned" }), null, "fixes learned on stage go");
    assert.equal((await c.workflows.findOne({ _id: DEMO_WORKFLOW_ID }))?.version, 1, "the patched demo workflow is restored");
    assert.ok(await c.fixes.findOne({ _id: "fix-other" }));
    assert.equal((await c.fixes.findOne({ workspaceId: DEMO_WORKSPACE_ID }))?.embedding?.length, 1024);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
