import { test } from "node:test";
import assert from "node:assert/strict";
import { sign, verify } from "../auth/session.ts";
import { signShare, verifyShare } from "./token.ts";

const SECRET = "s".repeat(40);
const now = new Date("2026-12-14T20:00:00Z");
const later = (s: number) => new Date(now.getTime() + s * 1000);

test("a share token round-trips until it expires", () => {
  const t = signShare("sh_1", later(3600), SECRET);
  assert.equal(verifyShare(t, SECRET, now), "sh_1");
  assert.equal(verifyShare(t, SECRET, later(3600)), null, "expired at the second");
  assert.equal(verifyShare(t, "x".repeat(40), now), null, "another secret");
});

test("tampered, truncated and foreign tokens are refused", () => {
  const t = signShare("sh_1", later(3600), SECRET);
  const [body, sig] = t.split(".") as [string, string];
  const forged = Buffer.from(JSON.stringify({ s: "sh_2", e: 9e9 })).toString("base64url");
  for (const bad of [`${forged}.${sig}`, body, `${t}.x`, "", "a.b", `${body}.${sig.slice(1)}`]) assert.equal(verifyShare(bad, SECRET, now), null, bad);
  assert.equal(verifyShare(sign({ s: "sh_1", e: 9e9 }, SECRET, "session"), SECRET, now), null, "a session-style token isn't a share token");
  assert.equal(verify(t, SECRET, "session"), null, "a share token isn't a session cookie");
});
