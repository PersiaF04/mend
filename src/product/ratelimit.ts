/**
 * Rate limits for the product API's mutating routes (#149), stored in Atlas so they
 * hold across stateless instances (#88): a fixed one-minute window per IP and per
 * signed-in user, counted with an atomic upsert; the TTL index on `expiresAt`
 * clears old windows. If Atlas can't count, the request goes through (fail open).
 */
import type { IncomingMessage } from "node:http";
import type { Db } from "mongodb";
import { readCookie, verify, COOKIE, type Session } from "../auth/session.ts";
import { PRODUCT } from "./db.ts";
import { HttpError } from "./http.ts";

export const LIMITS = { ip: 120, user: 60 } as const; // requests per minute
const WINDOW_MS = 60_000;

type Counter = { _id: string; count: number; expiresAt: Date };

/**
 * The caller's IP. x-forwarded-for is trusted only behind a proxy that overwrites it
 * (Vercel, or MEND_TRUST_PROXY=1); self-hosted, a client could send any value (#391).
 */
export function clientIp(req: IncomingMessage, env: NodeJS.ProcessEnv = process.env): string {
  if (!env.VERCEL && env.MEND_TRUST_PROXY !== "1") return req.socket?.remoteAddress || "unknown";
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket?.remoteAddress || "unknown";
}

async function hit(db: Db, key: string, now: number): Promise<{ count: number; resetAt: number }> {
  const start = now - (now % WINDOW_MS);
  const doc = await db.collection<Counter>(PRODUCT.rateLimits).findOneAndUpdate(
    { _id: `${key}:${start}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + WINDOW_MS) } },
    { upsert: true, returnDocument: "after" },
  );
  return { count: doc?.count ?? 1, resetAt: start + WINDOW_MS };
}

/** Throws 429 (with retryAfter seconds) when the IP or the signed-in user is over its limit. */
export async function rateLimit(db: Db, req: IncomingMessage, secret: string | undefined, now = Date.now()): Promise<void> {
  const raw = secret ? readCookie(req, COOKIE) : undefined;
  const uid = raw && secret ? verify<Session>(raw, secret, "session")?.uid : undefined;
  const checks: Array<[string, number]> = [[`ip:${clientIp(req)}`, LIMITS.ip]];
  if (uid) checks.push([`user:${uid}`, LIMITS.user]);
  for (const [key, max] of checks) {
    let r: { count: number; resetAt: number };
    try {
      r = await hit(db, key, now);
    } catch {
      return; // fail open: a counting hiccup must never block the product
    }
    if (r.count > max) {
      const retryAfter = Math.max(1, Math.ceil((r.resetAt - now) / 1000));
      throw Object.assign(new HttpError(429, "rate_limited", `too many requests; try again in ${retryAfter}s`), { retryAfter });
    }
  }
}
