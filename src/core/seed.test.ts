import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../adapters/fakes.ts";
import { collections, connect } from "./db.ts";
import { seed } from "./seed.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("seed loads the demo world and is safe to re-run", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 120_000 }, async () => {
  const { client, db } = await connect(uri, `mend_core_seed_${Date.now()}`);
  try {
    await seed(db, new FakeVoyage());
    const result = await seed(db, new FakeVoyage());
    assert.deepEqual(result, { search: true, workflows: 23, runs: 350, fixes: 2 });
    const c = collections(db);
    assert.equal(await c.runs.countDocuments(), 350, "no duplicate runs after a re-seed");
    assert.equal(await c.workflows.countDocuments({ fieldPaths: "invoice.subscription" }), 7);
    const hits = await c.fixes.aggregate([{ $search: { index: "fixes_search", text: { query: "invoice.subscription", path: "searchText" } } }]).toArray();
    assert.equal(hits.length, 2, "seeded fixes are searchable as soon as seed returns");
    const fix = await c.fixes.findOne({});
    assert.equal(fix?.embedding?.length, 1024);
    assert.ok((await c.runs.findOne({}))?.startedAt instanceof Date);
  } finally {
    await client.db(db.databaseName).dropDatabase();
    await client.close();
  }
});
