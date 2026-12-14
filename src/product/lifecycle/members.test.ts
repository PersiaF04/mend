import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "../testkit.ts";

test("removing a member revokes their open invites and records it", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Brightside" }, await cookieFor("github:1"));
    const ws = made.json._id as string;
    const owner = made.cookie;
    await p.db.collection("members").insertOne({ _id: "m-bob", workspaceId: ws, userId: "github:2", login: "bob", role: "owner", joinedAt: new Date() } as never);
    const bob = await cookieFor("github:2", ws);

    const open = (await p.call("POST", "/api/invites", { role: "viewer" }, bob)).json.invite._id as string;
    const mine = (await p.call("POST", "/api/invites", { role: "viewer" }, owner)).json.invite._id as string;
    const week = new Date(Date.now() + 7 * 86_400_000);
    await p.db.collection("invites").insertMany([
      { _id: "inv-used", workspaceId: ws, role: "viewer", createdBy: "github:2", expiresAt: week, acceptedBy: "github:9" },
      { _id: "inv-other-ws", workspaceId: "ws_other", role: "viewer", createdBy: "github:2", expiresAt: week },
    ] as never);

    assert.equal((await p.call("DELETE", "/api/members/m-bob", undefined, owner)).status, 200);
    const left = (await p.db.collection("invites").find().toArray()).map((i) => i._id).sort();
    assert.deepEqual(left, ["inv-other-ws", "inv-used", mine].sort(), `bob's open invite ${open} is revoked, nothing else`);
    assert.equal((await p.call("GET", "/api/members", undefined, bob)).status, 403, "bob's session is dead");

    const ev = await p.db.collection("audit_events").findOne({ "target.id": "m-bob" });
    assert.deepEqual(ev?.detail, { invitesRevoked: 1 });
  } finally {
    await p.close();
  }
});
