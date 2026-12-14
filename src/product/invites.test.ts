import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

test("invite links: owner-only, signed, single use, 7-day expiry", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  let now = new Date("2026-12-14T12:00:00Z");
  const p = await startProduct({ now: () => now });
  try {
    const owner = (await p.call("POST", "/api/workspaces", { name: "Brightside" }, await cookieFor("github:1"))).cookie;
    const made = await p.call("POST", "/api/invites", { role: "viewer" }, owner);
    assert.equal(made.status, 201);
    assert.equal(new Date(made.json.invite.expiresAt).toISOString(), "2026-12-21T12:00:00.000Z");
    assert.match(made.json.path, /^\/join\?token=/);
    assert.equal((await p.call("GET", "/api/invites", undefined, owner)).json.length, 1);

    const bob = await cookieFor("github:2");
    const tampered = made.json.token.replace(/.$/, (c: string) => (c === "A" ? "B" : "A"));
    assert.equal((await p.call("POST", "/api/invites/accept", { token: tampered }, bob)).json.error.code, "invite_invalid");
    assert.equal((await p.call("POST", "/api/invites/accept", { token: made.json.token }, await cookieFor("demo"))).status, 403);

    const joined = await p.call("POST", "/api/invites/accept", { token: made.json.token }, bob);
    assert.deepEqual([joined.status, joined.json.role], [200, "viewer"]);
    const members = (await p.call("GET", "/api/members", undefined, joined.cookie)).json;
    assert.deepEqual(members.map((m: { userId: string }) => m.userId), ["github:1", "github:2"]);
    assert.equal((await p.call("POST", "/api/invites/accept", { token: made.json.token }, await cookieFor("github:3"))).status, 410);
    assert.equal((await p.call("POST", "/api/invites", {}, joined.cookie)).status, 403, "viewers can't invite");

    const late = await p.call("POST", "/api/invites", {}, owner);
    now = new Date("2026-12-22T12:00:00Z");
    assert.equal((await p.call("POST", "/api/invites/accept", { token: late.json.token }, await cookieFor("github:4"))).json.error.code, "invite_invalid");
    assert.equal((await p.call("DELETE", `/api/invites/${late.json.invite._id}`, undefined, owner)).status, 200);
    const actions = (await p.db.collection("audit_events").find().toArray()).map((e) => e.action).sort();
    assert.deepEqual(actions, ["create", "invite", "invite", "join"]);
  } finally {
    await p.close();
  }
});
