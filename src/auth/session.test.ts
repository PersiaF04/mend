import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { HttpError } from "../product/http.ts";
import { COOKIE, issueSession, readCookie, requireRole, requireSession, sessionSecret, sign, verify } from "./session.ts";

const secret = "s".repeat(40);
const req = (cookie?: string) => ({ headers: cookie ? { cookie } : {} }) as IncomingMessage;
const asCookie = (setCookie: string) => setCookie.split(";")[0] ?? "";
const status = (code: number) => (err: unknown) => err instanceof HttpError && err.status === code;

test("issued cookie is httpOnly, Secure, SameSite=Lax and round-trips", () => {
  const header = issueSession({ uid: "github:1", login: "persia", ws: "ws-1" }, secret);
  assert.match(header, /HttpOnly; Secure; SameSite=Lax; Max-Age=604800/);
  const s = requireSession(req(`other=1; ${asCookie(header)}`), secret);
  assert.deepEqual([s.uid, s.login, s.ws], ["github:1", "persia", "ws-1"]);
});

test("a forged, tampered or expired cookie is a 401", () => {
  const good = asCookie(issueSession({ uid: "github:1", login: "p", ws: "ws-1" }, secret));
  const forged = `${COOKIE}=${sign({ uid: "github:1", login: "p", ws: "ws-other", exp: 9e9 }, "x".repeat(40))}`;
  const sig = (readCookie(req(good), COOKIE) ?? "").split(".")[1];
  const swapped = `${COOKIE}=${Buffer.from(JSON.stringify({ uid: "github:2", ws: "ws-1", exp: 9e9 })).toString("base64url")}.${sig}`;
  for (const c of [undefined, forged, swapped, `${COOKIE}=junk`]) assert.throws(() => requireSession(req(c), secret), status(401));
  const old = asCookie(issueSession({ uid: "u", login: "p", ws: "w" }, secret, 60, Date.now() - 120_000));
  assert.throws(() => requireSession(req(old), secret), status(401));
  assert.equal(verify("a.b", secret), null);
});

test("requireRole ranks owner > engineer > viewer", () => {
  assert.equal(requireRole("owner", "engineer"), "owner");
  assert.throws(() => requireRole("viewer", "engineer"), status(403));
  assert.throws(() => requireRole(undefined, "viewer"), status(403));
});

test("a missing or short MEND_SESSION_SECRET is a 503, not a weak key", () => {
  assert.throws(() => sessionSecret({}), status(503));
  assert.throws(() => sessionSecret({ MEND_SESSION_SECRET: "short" }), status(503));
  assert.equal(sessionSecret({ MEND_SESSION_SECRET: secret }), secret);
});
