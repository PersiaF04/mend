// #860: viewer GETs reuse a membership read for 3 s; writes, removals and stronger roles never do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cachedMember, forgetMember, rememberMember, TTL_MS } from "./member-cache.ts";
import { PRODUCT } from "./db.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const m = { _id: "m1", workspaceId: "ws-x", userId: "u1", login: "u", role: "viewer", joinedAt: new Date() } as const;

test("a remembered member is served for TTL_MS, then read again; forget drops it", () => {
  rememberMember(m, 1_000);
  assert.equal(cachedMember("ws-x", "u1", 1_000 + TTL_MS - 1), m);
  assert.equal(cachedMember("ws-x", "u1", 1_000 + TTL_MS), undefined);
  assert.equal(cachedMember("ws-y", "u1", 1_000), undefined, "keyed by workspace too");
  rememberMember(m);
  forgetMember("ws-x", "u1");
  assert.equal(cachedMember("ws-x", "u1"), undefined);
});

test("product GETs skip the membership round trip; a removed member is refused at once", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const ws = `ws_cache_${Date.now()}`;
    await p.db.collection(PRODUCT.members).insertMany([
      { _id: `${ws}-o`, workspaceId: ws, userId: "github:1", login: "o", role: "owner", joinedAt: new Date() },
      { _id: `${ws}-v`, workspaceId: ws, userId: "github:2", login: "v", role: "viewer", joinedAt: new Date() },
    ] as never[]);
    const owner = await cookieFor("github:1", ws, "o");
    const viewer = await cookieFor("github:2", ws, "v");
    await p.call("GET", "/api/clients", undefined, viewer);
    p.ops.length = 0;
    assert.equal((await p.call("GET", "/api/clients", undefined, viewer)).status, 200);
    assert.deepEqual(p.ops, ["clients.find"], "the second GET reuses the membership");
    p.ops.length = 0;
    assert.equal((await p.call("POST", "/api/clients", { name: "Acme" }, viewer)).status, 403, "a write checks the role in Atlas");
    assert.ok(p.ops.includes("members.findOne"));
    assert.equal((await p.call("DELETE", `/api/members/${ws}-v`, undefined, owner)).status, 200);
    assert.equal((await p.call("GET", "/api/clients", undefined, viewer)).status, 403, "removal forgets the cached membership");
  } finally {
    await p.close();
  }
});
