import assert from "node:assert/strict";
import { test } from "node:test";
import type { Db } from "mongodb";
import { memoryNonceStore, mongoNonceStore, sign, verifyWebhook } from "./verify.ts";

const secret = "test-secret-not-real";
const now = Date.UTC(2026, 11, 15, 20, 15);
const ts = String(now / 1000);
const body = JSON.stringify({ execution: { id: "6214" } });
const signed = (over: Record<string, string> = {}, b = body) => ({
  "x-mend-timestamp": ts,
  "x-mend-nonce": "nonce-6214-a",
  "x-mend-signature": sign(secret, over["x-mend-timestamp"] ?? ts, over["x-mend-nonce"] ?? "nonce-6214-a", b),
  ...over,
});
const check = (headers: Record<string, string>, opts: { rawBody?: string; secret?: string; nonces?: ReturnType<typeof memoryNonceStore>; at?: number } = {}) =>
  verifyWebhook({ headers, rawBody: opts.rawBody ?? body, secret: "secret" in opts ? opts.secret : secret, nonces: opts.nonces ?? memoryNonceStore(() => now), now: opts.at ?? now });

test("a correctly signed request passes once, and its replay is refused", async () => {
  const nonces = memoryNonceStore(() => now);
  assert.deepEqual(await check(signed(), { nonces }), { ok: true, nonce: "nonce-6214-a" });
  assert.deepEqual(await check(signed(), { nonces }), { ok: false, status: 401, reason: "replayed nonce" });
});

test("closed when the secret is unset", async () => {
  assert.equal((await check(signed(), { secret: undefined })).ok, false);
  const v = await check(signed(), { secret: "" });
  assert.ok(!v.ok && v.status === 503);
});

test("a tampered body, wrong secret or missing header is refused", async () => {
  assert.deepEqual(await check(signed(), { rawBody: body.replace("6214", "6215") }), { ok: false, status: 401, reason: "bad signature" });
  assert.deepEqual(await check(signed(), { secret: "other-secret" }), { ok: false, status: 401, reason: "bad signature" });
  assert.deepEqual(await check({ ...signed(), "x-mend-signature": "sha256=00" }), { ok: false, status: 401, reason: "bad signature" });
  const { "x-mend-nonce": _, ...noNonce } = signed();
  assert.deepEqual(await check(noNonce), { ok: false, status: 401, reason: "missing signature headers" });
});

test("timestamps outside 5 minutes are refused, both ways", async () => {
  assert.equal((await check(signed(), { at: now + 4 * 60_000 })).ok, true);
  assert.deepEqual(await check(signed(), { at: now + 6 * 60_000 }), { ok: false, status: 401, reason: "timestamp outside the 5-minute window" });
  assert.equal((await check(signed(), { at: now - 6 * 60_000 })).ok, false);
  assert.deepEqual(await check(signed({ "x-mend-timestamp": "soon" })), { ok: false, status: 401, reason: "bad timestamp" });
});

test("a forged request doesn't burn the real sender's nonce", async () => {
  const nonces = memoryNonceStore(() => now);
  assert.equal((await check({ ...signed(), "x-mend-signature": "sha256=forged" }, { nonces })).ok, false);
  assert.equal((await check(signed(), { nonces })).ok, true);
});

test("the memory store forgets a nonce once it expires", async () => {
  let clock = now;
  const nonces = memoryNonceStore(() => clock);
  assert.equal(await nonces.claim("n-1", new Date(now + 1000)), true);
  assert.equal(await nonces.claim("n-1", new Date(now + 1000)), false);
  clock = now + 2000;
  assert.equal(await nonces.claim("n-1", new Date(clock + 1000)), true);
});

test("the Atlas store makes a TTL index once and treats a duplicate key as a replay", async () => {
  const ids = new Set<string>();
  const indexes: unknown[] = [];
  const coll = {
    createIndex: async (...a: unknown[]) => void indexes.push(a),
    insertOne: async (d: { _id: string }) => {
      if (ids.has(d._id)) throw Object.assign(new Error("E11000"), { code: 11000 });
      ids.add(d._id);
    },
  };
  const store = mongoNonceStore({ collection: () => coll } as unknown as Db);
  assert.equal(await store.claim("n-1", new Date(now)), true);
  assert.equal(await store.claim("n-1", new Date(now)), false);
  assert.equal(await store.claim("n-2", new Date(now)), true);
  assert.deepEqual(indexes, [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]]);
});
