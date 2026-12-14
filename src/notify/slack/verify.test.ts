// verifySlackSignature: Slack's v0 scheme — HMAC-SHA256 of "v0:ts:body", constant-time
// compared, with the 5-minute replay window checked before the signature.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifySlackSignature } from "./verify.ts";

const SECRET = "test-signing-secret";
const ts = () => String(Math.floor(Date.now() / 1000));
const sign = (secret: string, timestamp: string, body: string): string =>
  "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex");

test("a correctly signed request verifies", () => {
  const t = ts();
  assert.equal(verifySlackSignature(SECRET, t, "payload={}", sign(SECRET, t, "payload={}")), true);
});

test("a wrong secret or tampered body fails", () => {
  const t = ts();
  assert.equal(verifySlackSignature(SECRET, t, "payload={}", sign("other", t, "payload={}")), false);
  assert.equal(verifySlackSignature(SECRET, t, "payload={x}", sign(SECRET, t, "payload={}")), false);
});

test("a stale timestamp is a replay and fails before the signature check", () => {
  const old = String(Math.floor(Date.now() / 1000) - 301);
  assert.equal(verifySlackSignature(SECRET, old, "b", sign(SECRET, old, "b")), false);
  const future = String(Math.floor(Date.now() / 1000) + 301);
  assert.equal(verifySlackSignature(SECRET, future, "b", sign(SECRET, future, "b")), false);
  // a custom window widens or narrows the guard
  assert.equal(verifySlackSignature(SECRET, old, "b", sign(SECRET, old, "b"), { windowSec: 600 }), true);
});

test("malformed input returns false instead of throwing", () => {
  const t = ts();
  assert.equal(verifySlackSignature(SECRET, t, "b", "not-hex"), false);
  assert.equal(verifySlackSignature(SECRET, t, "b", ""), false);
  assert.equal(verifySlackSignature(SECRET, "not-a-number", "b", sign(SECRET, t, "b")), false);
});
