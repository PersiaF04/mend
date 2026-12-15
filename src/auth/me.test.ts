// Lane V: GET /api/me is one round trip (memberships and workspaces in one $lookup), same answer as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, spyDb, startProduct, TEST_URI } from "../product/testkit.ts";
import { PRODUCT } from "../product/db.ts";

test("spyDb logs reads per collection and passes the result through", async () => {
  const fake = { collection: (n: string) => ({ findOne: async () => ({ n }), insertOne: async () => 1 }), databaseName: "x" };
  const { db, ops } = spyDb(fake as never);
  assert.deepEqual(await db.collection("members").findOne({}), { n: "members" });
  await db.collection("members").insertOne({} as never);
  assert.deepEqual([ops, db.databaseName], [["members.findOne"], "x"]);
});

test("GET /api/me reads memberships and workspaces in one aggregation", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const at = new Date();
    await p.db.collection(PRODUCT.workspaces).insertMany([
      { _id: "ws-a", name: "A", slug: "a", createdAt: at }, { _id: "ws-b", name: "B", slug: "b", createdAt: at }, { _id: "ws-c", name: "C", slug: "c", createdAt: at },
    ] as never[]);
    await p.db.collection(PRODUCT.members).insertMany([
      { _id: "m1", workspaceId: "ws-a", userId: "github:1", login: "p", role: "owner", joinedAt: at },
      { _id: "m2", workspaceId: "ws-b", userId: "github:1", login: "p", role: "viewer", joinedAt: at },
      { _id: "m3", workspaceId: "ws-c", userId: "github:2", login: "q", role: "owner", joinedAt: at },
    ] as never[]);
    const cookie = await cookieFor("github:1", "ws-b", "p");
    p.ops.length = 0;
    const me = await p.call("GET", "/api/me", undefined, cookie);
    assert.equal(me.status, 200);
    assert.deepEqual(p.ops, ["members.aggregate"], "one round trip");
    assert.deepEqual([me.json.workspace._id, me.json.role, me.json.user], ["ws-b", "viewer", { id: "github:1", login: "p", demo: false }]);
    assert.deepEqual(me.json.workspaces.sort((x: { _id: string }, y: { _id: string }) => x._id.localeCompare(y._id)), [
      { _id: "ws-a", name: "A", slug: "a", role: "owner" }, { _id: "ws-b", name: "B", slug: "b", role: "viewer" },
    ]);
    const none = await p.call("GET", "/api/me", undefined, await cookieFor("github:9", "", "z"));
    assert.deepEqual([none.json.workspace, none.json.role, none.json.workspaces], [null, null, []]);
  } finally {
    await p.close();
  }
});
