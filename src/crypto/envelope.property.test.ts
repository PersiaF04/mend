/**
 * Property tests for the secret envelope (#149, #539): any secret round-trips
 * under its owner and key version, survives a key rotation, and any single-bit
 * change to the IV, tag or ciphertext, a truncated tag or a different owner is
 * rejected without the plaintext in the error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fc from "fast-check";
import { keyringFromEnv, needsRotation, open, seal } from "./envelope.ts";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");
const ring = keyringFromEnv({ MEND_ENCRYPTION_KEY: k1 });
const rotated = keyringFromEnv({ MEND_ENCRYPTION_KEY: k2, MEND_ENCRYPTION_KEY_VERSION: "2", MEND_ENCRYPTION_KEYS_OLD: `1:${k1}` });

const secret = fc.string({ unit: "binary", maxLength: 200 });
const owner = fc.string({ maxLength: 40 });
const DENIED = /^secret could not be decrypted \(wrong key or tampered\)$/;

/** Asserts `open` rejects with the one fixed message, so the error can't carry the secret. */
function rejects(fn: () => unknown, why: string) {
  assert.throws(fn, (err: Error) => DENIED.test(err.message), why);
}

test("property: seal then open returns the secret, before and after a key rotation", () => {
  fc.assert(
    fc.property(secret, owner, (s, aad) => {
      const sealed = seal(s, ring, aad);
      assert.equal(open(sealed, ring, aad), s);
      assert.equal(open(sealed, rotated, aad), s, "an old envelope opens with the rotated keyring");
      assert.equal(needsRotation(sealed, rotated), true);
      const resealed = seal(open(sealed, rotated, aad), rotated, aad);
      assert.equal(resealed.v, 2);
      assert.equal(open(resealed, rotated, aad), s);
    }),
    { numRuns: 300 },
  );
});

test("property: flipping any bit of the iv, tag or data is detected", () => {
  fc.assert(
    fc.property(secret, owner, fc.constantFrom("iv", "tag", "data"), fc.nat(), fc.nat(7), (s, aad, field, at, bit) => {
      const sealed = seal(s, ring, aad);
      const bytes = Buffer.from(sealed[field], "base64");
      fc.pre(bytes.length > 0); // an empty secret has no ciphertext bytes to flip
      bytes[at % bytes.length]! ^= 1 << bit;
      rejects(() => open({ ...sealed, [field]: bytes.toString("base64") }, ring, aad), `${field} bit flip`);
    }),
    { numRuns: 500 },
  );
});

test("property: a truncated tag, another owner or a stranger's key is rejected", () => {
  const stranger = keyringFromEnv({ MEND_ENCRYPTION_KEY: randomBytes(32).toString("base64") });
  fc.assert(
    fc.property(secret, owner, owner, fc.nat(15), (s, aad, other, keep) => {
      const sealed = seal(s, ring, aad);
      const tag = Buffer.from(sealed.tag, "base64").subarray(0, keep).toString("base64");
      rejects(() => open({ ...sealed, tag }, ring, aad), `tag cut to ${keep} bytes`);
      rejects(() => open(sealed, stranger, aad), "stranger key");
      if (other !== aad) rejects(() => open(sealed, ring, other), "other owner");
    }),
    { numRuns: 300 },
  );
});

test("property: the envelope never carries the secret in the clear", () => {
  const apiKey = fc.string({ unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789_"), minLength: 16, maxLength: 64 });
  fc.assert(
    fc.property(apiKey, owner, (s, aad) => {
      const text = JSON.stringify(seal(s, ring, aad));
      assert.equal(text.includes(s), false);
      assert.equal(text.includes(Buffer.from(s).toString("base64").slice(0, 16)), false);
    }),
    { numRuns: 200 },
  );
});
