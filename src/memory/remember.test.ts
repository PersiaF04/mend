import { test } from "node:test";
import assert from "node:assert/strict";
import { collections, connect, ensureIndexes, waitForSearchIndexes } from "../core/db.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { rememberFix } from "./remember.ts";
import { similar, type Embedder } from "./similar.ts";

/** Feature-hashed vectors, like lane 0's FakeVoyage: shared tokens raise cosine similarity. */
const hashed: Embedder = {
  embed: async (texts) =>
    texts.map((t) => {
      const v = new Array<number>(1024).fill(0);
      for (const tok of t.toLowerCase().match(/[a-z0-9_.]+/g) ?? []) {
        let h = 0x811c9dc5;
        for (let i = 0; i < tok.length; i++) h = Math.imul(h ^ tok.charCodeAt(i), 0x01000193) >>> 0;
        v[h % 1024]! += 1;
      }
      const n = Math.hypot(...v) || 1;
      return v.map((x) => x / n);
    }),
};

const fix = (id: string, searchText: string) => ({
  _id: id, workflowId: `wf-${id}`, kind: "structural" as const, summary: searchText, searchText,
  patches: [{ node: "Map invoice to deal", before: "a", after: "b" }], createdAt: new Date(),
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("rememberFix waits until searchable, then similar() finds it", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 180_000 }, async () => {
  const { client, db } = await connect(uri, `mend_mem_${Date.now()}`);
  try {
    assert.equal((await ensureIndexes(db)).search, true);
    await waitForSearchIndexes(db);
    const { fixes } = collections(db);
    const embedder = voyageFromEnv() ?? hashed;

    await rememberFix(fix("hubspot", "hubspot contact owner renamed to hubspot_owner_id"), { fixes, embedder, timeoutMs: 60_000 });
    const { fix: saved, waitedMs } = await rememberFix(
      fix("basil", "Renewal deal has no subscription id invoice.subscription stripe 2025-03-31.basil"),
      { fixes, embedder, timeoutMs: 60_000 },
    );
    assert.equal(saved.embedding?.length, 1024);
    assert.ok(waitedMs >= 0);

    const res = await similar(
      { message: "Renewal deal has no subscription id", fieldPath: "invoice.subscription", vendor: "stripe" },
      { fixes, embedder },
    );
    assert.equal(res.method, "rankFusion", "Atlas Local runs $rankFusion");
    assert.equal(res.hits[0]?.fix._id, "basil");
    assert.equal(res.hits[0]?.fix.embedding, undefined, "embedding projected out");
    assert.match(res.hits[0]!.label, /^lexical #1 · semantic #1 → fused #1$/);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
