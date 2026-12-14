import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import type { Db } from "mongodb";
import { clientIp, LIMITS, rateLimit } from "./ratelimit.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.0.0.1" } }) as unknown as IncomingMessage;

test("clientIp takes the first forwarded hop on Vercel, else the socket", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "203.0.113.7, 10.1.1.1" }), { VERCEL: "1" }), "203.0.113.7");
  assert.equal(clientIp(req({ "x-forwarded-for": "203.0.113.7" }), { MEND_TRUST_PROXY: "1" }), "203.0.113.7");
  assert.equal(clientIp(req({}), { VERCEL: "1" }), "10.0.0.1");
});

test("#391: self-hosted, a client-sent x-forwarded-for is ignored", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "198.51.100.1" }), {}), "10.0.0.1");
});

test("a counting failure fails open", async () => {
  const broken = { collection: () => ({ findOneAndUpdate: async () => { throw new Error("atlas down"); } }) } as unknown as Db;
  await rateLimit(broken, req({}), undefined);
});

test("mutations are limited per IP and per user in Atlas; GETs aren't", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const ip = { "x-forwarded-for": "198.51.100.9" };
    const owner = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"), ip)).cookie;
    for (let i = 1; i < LIMITS.user; i++) await p.call("POST", "/api/clients", { name: `Client ${i}` }, owner, ip);
    const over = await p.call("POST", "/api/clients", { name: "One too many" }, owner, { "x-forwarded-for": "198.51.100.10" });
    assert.deepEqual([over.status, over.json.error.code], [429, "rate_limited"], "per user, whatever the IP");
    assert.equal((await p.call("GET", "/api/clients", undefined, owner, ip)).status, 200);

    const counters = await p.db.collection("rate_limits").find().toArray();
    assert.ok(counters.every((c) => c.expiresAt instanceof Date), "TTL clears old windows");
    const ttl = (await p.db.collection("rate_limits").indexes()).find((i) => i.key.expiresAt);
    assert.equal(ttl?.expireAfterSeconds, 0);

    // A bad body still gets one consistent error shape, with zod's issues.
    const bad = await p.call("POST", "/api/workspaces", { name: 42 }, await cookieFor("github:2"));
    assert.equal(bad.json.error.code, "invalid_body");
    assert.ok(Array.isArray(bad.json.error.issues));
  } finally {
    await p.close();
  }
});
