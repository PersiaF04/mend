import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { keyringFromEnv, last4, needsRotation, open, seal } from "./envelope.ts";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");
const ring = keyringFromEnv({ MEND_ENCRYPTION_KEY: k1 });
const secret = "n8n_api_key_0123456789abcdef";

test("seal then open round-trips, with a fresh IV each time", () => {
  const a = seal(secret, ring, "conn-1");
  const b = seal(secret, ring, "conn-1");
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
  assert.equal(a.v, 1);
  assert.equal(open(a, ring, "conn-1"), secret);
});

test("the envelope never contains the plaintext", () => {
  assert.equal(JSON.stringify(seal(secret, ring)).includes(secret), false);
  assert.equal(JSON.stringify(seal(secret, ring)).includes(Buffer.from(secret).toString("base64")), false);
});

test("tampering, a wrong owner or a wrong key fails without leaking", () => {
  const s = seal(secret, ring, "conn-1");
  const flipped = Buffer.from(s.data, "base64");
  flipped[0] = (flipped[0] ?? 0) ^ 1;
  for (const attempt of [
    () => open({ ...s, data: flipped.toString("base64") }, ring, "conn-1"),
    () => open(s, ring, "conn-2"),
    () => open(s, keyringFromEnv({ MEND_ENCRYPTION_KEY: k2 }), "conn-1"),
  ]) {
    assert.throws(attempt, (err: Error) => !err.message.includes(secret) && /could not be decrypted/.test(err.message));
  }
});

test("key rotation: old envelopes open with the old key and are flagged for re-sealing", () => {
  const old = seal(secret, ring);
  const rotated = keyringFromEnv({ MEND_ENCRYPTION_KEY: k2, MEND_ENCRYPTION_KEY_VERSION: "2", MEND_ENCRYPTION_KEYS_OLD: `1:${k1}` });
  assert.equal(open(old, rotated), secret);
  assert.equal(needsRotation(old, rotated), true);
  assert.equal(seal(secret, rotated).v, 2);
});

test("bad config is rejected and last4 shows only the tail", () => {
  assert.throws(() => keyringFromEnv({}), /MEND_ENCRYPTION_KEY is not set/);
  assert.throws(() => keyringFromEnv({ MEND_ENCRYPTION_KEY: "c2hvcnQ=" }), /32 bytes/);
  assert.equal(last4(secret), "cdef");
});

test("#400: a truncated auth tag is refused", () => {
  const sealed = seal("sk_live_1234", ring, "conn-1");
  const short = { ...sealed, tag: Buffer.from(sealed.tag, "base64").subarray(0, 4).toString("base64") };
  assert.throws(() => open(short, ring, "conn-1"), /could not be decrypted/);
  assert.equal(open(sealed, ring, "conn-1"), "sk_live_1234");
});
