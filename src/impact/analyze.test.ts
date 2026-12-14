import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import { analyzeChange, blastRadius } from "./analyze.ts";
import { BASIL, WORKFLOWS } from "./fixture.ts";
import { matchImpacts } from "./match.ts";
import { generateFixtures } from "../core/fixtures-runs.ts";
import { WorkflowSchema } from "../core/types.ts";

test("Basil flags 7 workflows across 3 clients and 3 platforms on the fixture", () => {
  const impacts = matchImpacts(BASIL, WORKFLOWS);
  assert.deepEqual(blastRadius(impacts), { workflows: 7, clients: 3, platforms: 3 });
  assert.equal(impacts.filter((i) => i.severity === "high").length, 3);
  assert.ok(!impacts.some((i) => i.fieldPath === "invoice.subscription_details"), "look-alike path flagged");
});

test("the shipped Basil change flags 7 workflows on the seeded world, not the 2 already migrated to invoice.parent", () => {
  const f = generateFixtures();
  const impacts = matchImpacts(f.vendorChanges[0]!, f.workflows.map((w) => WorkflowSchema.parse(w)));
  assert.deepEqual(blastRadius(impacts), { workflows: 7, clients: 3, platforms: 3 });
  assert.ok(!impacts.some((i) => i.workflowId.startsWith("wf-kite-n8n-")), "a workflow already on invoice.parent was flagged");
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("analyzeChange pre-filters in Mongo and upserts idempotently", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_impact_${Date.now()}`);
  try {
    await db.collection("workflows").insertMany(WORKFLOWS as never[]);
    const first = await analyzeChange(db, BASIL, new Date("2026-12-14T09:00:00Z"));
    assert.deepEqual(blastRadius(first), { workflows: 7, clients: 3, platforms: 3 });
    await analyzeChange(db, BASIL, new Date("2026-12-15T09:00:00Z"));
    const stored = await db.collection("impacts").find({ changeId: BASIL._id }).toArray();
    assert.equal(stored.length, 7, "re-run duplicated impacts");
    assert.ok(stored.every((i) => i.detectedAt.toISOString().startsWith("2026-12-14")), "detectedAt overwritten");
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
