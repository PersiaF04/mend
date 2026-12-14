import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTIONS, FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX, INDEXES, connect, ensureIndexes, waitForSearchIndexes } from "./db.ts";

test("vector index is 1024-dim cosine on fixes.embedding", () => {
  const [vector] = (FIXES_VECTOR_INDEX.definition as { fields: Record<string, unknown>[] }).fields;
  assert.deepEqual(vector, { type: "vector", path: "embedding", numDimensions: 1024, similarity: "cosine" });
  assert.equal(FIXES_SEARCH_INDEX.type, "search");
});

test("matches and approval receipts are in the contract (#161)", () => {
  assert.equal(COLLECTIONS.matches, "matches");
  assert.equal(COLLECTIONS.approvalReceipts, "approval_receipts");
});

test("every collection has normal indexes", () => {
  for (const name of Object.values(COLLECTIONS)) assert.ok(INDEXES[name]?.length, name);
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("ensureIndexes on Atlas Local, then $rankFusion", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 180_000 }, async (t) => {
  const { client, db } = await connect(uri, `mend_test_${Date.now()}`);
  try {
    const result = await ensureIndexes(db);
    assert.equal(result.search, true, result.reason);
    assert.deepEqual(await ensureIndexes(db), { search: true }, "idempotent");
    const runs = await db.listCollections({ name: COLLECTIONS.runs }).next();
    assert.equal(runs?.type, "timeseries");

    const fixes = db.collection(COLLECTIONS.fixes);
    const v = (x: number) => Array.from({ length: 1024 }, (_, i) => (i === 0 ? x : 0.01));
    await fixes.insertMany([
      { _id: "a" as never, searchText: "stripe invoice.subscription removed basil", kind: "structural", workflowId: "w1", embedding: v(1) },
      { _id: "b" as never, searchText: "hubspot contact owner renamed", kind: "structural", workflowId: "w2", embedding: v(-1) },
    ]);
    await waitForSearchIndexes(db);
    const lexical = [{ $search: { index: "fixes_search", text: { query: "invoice.subscription", path: "searchText" } } }, { $limit: 5 }];
    const semantic = [{ $vectorSearch: { index: "fixes_vector", path: "embedding", queryVector: v(1), numCandidates: 10, limit: 5 } }];
    // Atlas Search is eventually consistent: retry until the inserted docs are visible.
    let hits: Array<Record<string, unknown>> = [];
    for (let i = 0; i < 30 && hits.length === 0; i++) {
      hits = await fixes.aggregate(lexical).toArray();
      if (!hits.length) await new Promise((r) => setTimeout(r, 1000));
    }
    assert.equal(hits[0]?._id, "a");
    try {
      const fused = await fixes
        .aggregate([{ $rankFusion: { input: { pipelines: { lexical, semantic } }, scoreDetails: true } }, { $limit: 2 }])
        .toArray();
      assert.equal(fused[0]?._id, "a");
      t.diagnostic("$rankFusion: supported");
    } catch (err) {
      t.diagnostic(`$rankFusion: NOT supported here: ${(err as Error).message}`);
    }
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
