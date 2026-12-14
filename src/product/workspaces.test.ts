import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

test("create a workspace, list members, roles and the last-owner rule", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const ada = await cookieFor("github:1");
    assert.equal((await p.call("POST", "/api/workspaces", { name: "" }, ada)).json.error.code, "invalid_body");
    const made = await p.call("POST", "/api/workspaces", { name: "Brightside Ops!" }, ada);
    assert.equal(made.status, 201);
    assert.equal(made.json.slug, "brightside-ops");
    const owner = made.cookie;
    assert.equal((await p.call("POST", "/api/workspaces", { name: "Brightside Ops" }, ada)).status, 409, "slug taken");

    const [me] = (await p.call("GET", "/api/members", undefined, owner)).json;
    assert.deepEqual([me.userId, me.role], ["github:1", "owner"]);
    assert.equal((await p.call("PATCH", `/api/members/${me._id}`, { role: "viewer" }, owner)).json.error.code, "last_owner");
    assert.equal((await p.call("DELETE", `/api/members/${me._id}`, undefined, owner)).status, 409);

    // A second user is scoped out until they join; the demo user can't create workspaces.
    const bob = await cookieFor("github:2", made.json._id);
    assert.equal((await p.call("GET", "/api/members", undefined, bob)).json.error.code, "not_a_member");
    assert.equal((await p.call("POST", "/api/session/workspace", { workspaceId: made.json._id }, bob)).status, 403);
    assert.equal((await p.call("POST", "/api/workspaces", { name: "Mine" }, await cookieFor("demo"))).status, 403);

    await p.db.collection("members").insertOne({ _id: "m-bob", workspaceId: made.json._id, userId: "github:2", login: "bob", role: "viewer", joinedAt: new Date() } as never);
    assert.equal((await p.call("PATCH", "/api/members/m-bob", { role: "owner" }, bob)).json.error.code, "forbidden");
    assert.equal((await p.call("PATCH", "/api/members/m-bob", { role: "engineer" }, owner)).json.role, "engineer");
    assert.equal((await p.call("DELETE", "/api/members/m-bob", undefined, owner)).status, 200);
    const audit = await p.db.collection("audit_events").find({ workspaceId: made.json._id }).toArray();
    assert.deepEqual(audit.map((e) => e.action).sort(), ["create", "delete", "update"]);
  } finally {
    await p.close();
  }
});
