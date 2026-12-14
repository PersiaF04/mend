import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTIONS, INDEXES, connect, ensureIndexes } from "./db.ts";
import { PRODUCT } from "../product/db.ts";

const keys = (name: string) => (INDEXES[name] ?? []).map((i) => JSON.stringify(i.key));

test("the hot queries have their compound index declared", () => {
  assert.ok(keys(COLLECTIONS.impacts).includes(JSON.stringify({ changeId: 1, detectedAt: 1, _id: 1 })));
  assert.ok(keys(COLLECTIONS.approvals).includes(JSON.stringify({ proofId: 1, decidedAt: -1 })));
  assert.ok(keys(COLLECTIONS.approvals).includes(JSON.stringify({ decidedAt: -1 })));
  assert.ok(keys(COLLECTIONS.workflows).includes(JSON.stringify({ platform: 1, externalId: 1 })));
});

test("every core collection that carries workspaceId has a workspaceId-first index", () => {
  const scoped = [COLLECTIONS.workflows, COLLECTIONS.runs, COLLECTIONS.impacts, COLLECTIONS.failures, COLLECTIONS.fixes, COLLECTIONS.proofs, COLLECTIONS.approvals];
  for (const name of scoped) assert.ok((INDEXES[name] ?? []).some((i) => Object.keys(i.key)[0] === "workspaceId"), name);
});

test("no index declares a search or text type (Atlas M0 allows only 3 search indexes)", () => {
  for (const specs of Object.values(INDEXES)) for (const s of specs) assert.ok(!Object.values(s.key).includes("text" as never));
});

const uri = process.env.MONGODB_TEST_URI;
test("ensureIndexes also creates the product indexes, and runs twice", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 120_000 }, async () => {
  const { client, db } = await connect(uri, `mend_idx_${Date.now()}`);
  try {
    await ensureIndexes(db);
    await ensureIndexes(db);
    const audit = (await db.collection(PRODUCT.audit).indexes()).map((i) => JSON.stringify(i.key));
    assert.ok(audit.includes(JSON.stringify({ workspaceId: 1, action: 1, at: -1, _id: -1 })), audit.join(" "));
    const runs = (await db.collection(COLLECTIONS.runs).indexes()).map((i) => JSON.stringify(i.key));
    assert.ok(runs.includes(JSON.stringify({ workspaceId: 1, startedAt: -1 })), runs.join(" "));
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
