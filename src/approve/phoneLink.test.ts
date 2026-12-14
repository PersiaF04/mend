// phoneLink: HMAC-signed approve URLs for the phone page — round-trip, tamper
// and expiry rejected with a reason, never a throw.
import { test } from "node:test";
import assert from "node:assert/strict";
import { issuePhoneLink, verifyPhoneLink } from "./phoneLink.ts";

const KEY = "test-link-key";
const NOW = new Date("2025-12-15T09:00:00Z");
const issue = (over = {}) =>
  issuePhoneLink({ fixId: "fix-1", proofId: "proof-1", baseUrl: "http://mend.local", key: KEY, now: () => NOW, ...over });
const queryOf = (url: string) => new URL(url).searchParams;

test("an issued link verifies and hands back its fix/proof ids", () => {
  const check = verifyPhoneLink(queryOf(issue()), KEY, () => NOW);
  assert.deepEqual(check, { ok: true, fixId: "fix-1", proofId: "proof-1" });
});

test("a tampered fix id fails the signature", () => {
  const q = queryOf(issue());
  q.set("f", "fix-EVIL");
  assert.equal(verifyPhoneLink(q, KEY, () => NOW).reason, "bad-signature");
});

test("an expired link is refused", () => {
  const q = queryOf(issue({ ttlMs: 0 }));
  assert.equal(verifyPhoneLink(q, KEY, () => new Date(NOW.getTime() + 1)).reason, "expired");
});

test("missing pieces are malformed, never a throw", () => {
  assert.equal(verifyPhoneLink({}, KEY).reason, "malformed");
  assert.equal(verifyPhoneLink(new URLSearchParams("f=fix-1"), KEY).reason, "malformed");
});

test("a different key cannot verify the link", () => {
  assert.equal(verifyPhoneLink(queryOf(issue()), "other-key", () => NOW).reason, "bad-signature");
});
