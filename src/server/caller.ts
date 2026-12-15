/**
 * Who is calling a lane 8 route (#204): a signed-in person (the session cookie from
 * src/auth) or a script holding MEND_TRIGGER_TOKEN. Anything else is anonymous.
 */
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { requireSession } from "../auth/session.ts";

export type Caller = { kind: "session"; login: string; ws: string } | { kind: "token" };

export function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hasToken(req: IncomingMessage, token: string | undefined): boolean {
  const auth = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
  return !!token && sameToken(auth, token);
}

export function caller(req: IncomingMessage, token: string | undefined, env: NodeJS.ProcessEnv = process.env): Caller | null {
  const secret = env.MEND_SESSION_SECRET ?? "";
  if (secret.length >= 32) {
    try {
      const s = requireSession(req, secret);
      return { kind: "session", login: s.login, ws: s.ws };
    } catch {
      // no valid session: fall through to the token
    }
  }
  return hasToken(req, token) ? { kind: "token" } : null;
}

/** The CORS origin to echo: only a configured, exact origin, never `*`. */
export function allowedOrigin(req: IncomingMessage, configured: string | undefined): string | undefined {
  const origin = req.headers.origin;
  return configured && configured !== "*" && origin === configured ? origin : undefined;
}
