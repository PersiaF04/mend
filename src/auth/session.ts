/**
 * Stateless sessions (#88, #149): an HMAC-SHA256-signed cookie, httpOnly, Secure,
 * SameSite=Lax, keyed by MEND_SESSION_SECRET. The cookie names the user and the
 * workspace; the member's role is read from Atlas on each request so removals bite.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Role } from "../core/types.ts";
import { HttpError } from "../product/http.ts";

export const COOKIE = "mend_session";
const WEEK = 7 * 24 * 3600;
export const DEMO_TTL = 8 * 3600;

export interface Session {
  uid: string; // "github:<id>" or "demo"
  login: string;
  ws: string; // current workspace id
  exp: number; // unix seconds
}

export function sessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const s = env.MEND_SESSION_SECRET ?? "";
  if (s.length < 32) throw new HttpError(503, "auth_not_configured", "MEND_SESSION_SECRET must be set (32+ characters)");
  return s;
}

/** What a signed token is for. It is bound into the MAC, so one kind never verifies as another (#343). */
export type TokenType = "session" | "oauth_state" | "invite";

const mac = (typ: TokenType, data: string, secret: string) => createHmac("sha256", secret).update(`mend/${typ}.${data}`).digest("base64url");

export function sign(payload: object, secret: string, typ: TokenType): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(typ, body, secret)}`;
}

/** The payload if the signature matches for this token type, else null. Constant-time compare. */
export function verify<T>(token: string, secret: string, typ: TokenType): T | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(typ, body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as T;
  } catch {
    return null;
  }
}

export function readCookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function cookieHeader(name: string, value: string, maxAge: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function issueSession(s: Omit<Session, "exp">, secret: string, ttl = WEEK, now = Date.now()): string {
  return cookieHeader(COOKIE, sign({ ...s, exp: Math.floor(now / 1000) + ttl }, secret, "session"), ttl);
}

export const clearSession = (): string => cookieHeader(COOKIE, "", 0);

/** The signed-in session, or a 401. */
export function requireSession(req: IncomingMessage, secret: string, now = Date.now()): Session {
  const raw = readCookie(req, COOKIE);
  const s = raw ? verify<Session>(raw, secret, "session") : null;
  const shaped = !!s && typeof s.uid === "string" && !!s.uid && typeof s.login === "string" && typeof s.ws === "string";
  if (!s || !shaped || typeof s.exp !== "number" || s.exp * 1000 < now) throw new HttpError(401, "unauthenticated", "sign in first");
  return s;
}

const RANK: Record<Role, number> = { viewer: 0, engineer: 1, owner: 2 };

/** Throws 403 unless `role` is at least `min` (owner > engineer > viewer). */
export function requireRole(role: Role | undefined, min: Role): Role {
  if (!role) throw new HttpError(403, "not_a_member", "you are not a member of this workspace");
  if (RANK[role] < RANK[min]) throw new HttpError(403, "forbidden", `needs the ${min} role`);
  return role;
}
