import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import { WorkspaceSchema } from "../core/types.ts";
import { ensureProductIndexes, newId, PRODUCT, PRODUCT_INDEXES } from "./db.ts";
import { DEMO_WORKSPACE_ID, ensureDemoWorkspace } from "./demo.ts";

test("every tenant collection is indexed on workspaceId first; rate limits expire by TTL", () => {
  for (const name of [PRODUCT.members, PRODUCT.invites, PRODUCT.clients, PRODUCT.connections, PRODUCT.audit]) {
    assert.equal(Object.keys(PRODUCT_INDEXES[name]?.[0]?.key ?? {})[0], "workspaceId", name);
  }
  assert.equal(PRODUCT_INDEXES[PRODUCT.rateLimits]?.[0]?.expireAfterSeconds, 0);
  assert.match(newId("cl"), /^cl_[0-9a-f]{20}$/);
});

const uri = process.env.MONGODB_TEST_URI;
test("indexes and the demo workspace are idempotent on Atlas Local", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_productdb_${Date.now()}`);
  try {
    await ensureProductIndexes(db);
    await ensureProductIndexes(db);
    const ws = await ensureDemoWorkspace(db);
    await ensureDemoWorkspace(db);
    assert.equal(WorkspaceSchema.parse(ws).demo, true);
    assert.equal(await db.collection(PRODUCT.workspaces).countDocuments({ _id: DEMO_WORKSPACE_ID as never }), 1);
    assert.equal((await db.collection(PRODUCT.members).findOne({ workspaceId: DEMO_WORKSPACE_ID }))?.role, "engineer");
    const names = (await db.collection(PRODUCT.members).indexes()).map((i) => i.name);
    assert.ok(names.includes("workspaceId_1_userId_1"));
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
