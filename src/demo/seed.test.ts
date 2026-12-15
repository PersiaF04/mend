import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, ensureIndexes } from "../core/db.ts";
import { FixSchema, RunSchema, WorkflowSchema, VendorChangeSchema } from "../core/types.ts";
import { BASIL, demoRuns, demoWorkflows, pastFixes, reset, seed } from "./seed.ts";

test("the demo world matches the contract and the storyline", () => {
  const wfs = demoWorkflows().map((w) => WorkflowSchema.parse(w));
  const hit = wfs.filter((w) => w.fieldPaths.includes("invoice.subscription"));
  assert.equal(hit.length, 7);
  assert.equal(new Set(hit.map((w) => w.client)).size, 3);
  assert.equal(new Set(hit.map((w) => w.platform)).size, 3);
  assert.ok(wfs.some((w) => w.externalId === "3uYBw1cQvJGTzd5G"));
  VendorChangeSchema.parse(BASIL);
  assert.equal(pastFixes().map((f) => FixSchema.parse(f)).length, 2);
  assert.equal(demoRuns("wf").map((r) => RunSchema.parse(r)).length, 50);
});

const uri = process.env.MONGODB_TEST_URI;
test("reset then seed is repeatable on Atlas Local", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_demo_seed_${Date.now()}`);
  try {
    await ensureIndexes(db);
    for (let i = 0; i < 2; i++) {
      await reset(db);
      assert.deepEqual(await seed(db), { workflows: 23, runs: 50, fixes: 2 });
    }
    assert.equal(await db.collection("workflows").countDocuments(), 23);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
