/**
 * Abuse protection for the sensitive routes (#349): a fixed window per IP and per
 * session, counted in Atlas. Over the limit answers 429 with Retry-After and a JSON
 * error. Fails open: if counting errors or takes over `timeoutMs`, the request goes
 * through, so the demo path never waits on the limiter. `MEND_RATELIMIT=0` turns it off.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { COOKIE, readCookie } from "../../auth/session.ts";
import { match, policies } from "./policy.ts";
import type { CounterStore } from "./window.ts";

export { memoryCounter, mongoCounter, type CounterStore } from "./window.ts";
export { policies, type Policy } from "./policy.ts";

export interface LimiterOptions {
  store: CounterStore;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  timeoutMs?: number;
}

/** The caller's IP: the first x-forwarded-for hop (Vercel sets it), else the socket. */
export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket?.remoteAddress || "unknown";
}

/** A stable, non-reversible id for the session cookie, if there is one. */
function sessionKey(req: IncomingMessage): string | undefined {
  const raw = readCookie(req, COOKIE);
  return raw ? createHash("sha256").update(raw).digest("base64url").slice(0, 22) : undefined;
}

/** Returns a gate: resolves true when it has answered 429, false to let the request on. */
export function createLimiter(opts: LimiterOptions) {
  const env = opts.env ?? process.env;
  const list = policies(env);
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? 500;
  const off = env.MEND_RATELIMIT === "0";

  const count = (key: string, start: number, windowMs: number): Promise<number> => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<number>((resolve) => (timer = setTimeout(resolve, timeoutMs, 0)));
    return Promise.race([opts.store.incr(key, start, windowMs).catch(() => 0), late]).finally(() => clearTimeout(timer));
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (off) return false;
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    const p = match(list, req.method, path);
    if (!p) return false;
    const t = now();
    const windowMs = p.windowSec * 1000;
    const start = t - (t % windowMs);
    const session = sessionKey(req);
    const checks: Array<[string, number]> = [];
    if (p.perIp > 0) checks.push([`${p.name}:ip:${clientIp(req)}`, p.perIp]);
    if (p.perSession > 0 && session) checks.push([`${p.name}:s:${session}`, p.perSession]);
    const counts = await Promise.all(checks.map(([key]) => count(key, start, windowMs)));
    if (!checks.some(([, max], i) => counts[i]! > max)) return false;
    const retryAfter = Math.max(1, Math.ceil((start + windowMs - t) / 1000));
    res.writeHead(429, { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(retryAfter) });
    res.end(JSON.stringify({ error: { code: "rate_limited", message: `too many requests; try again in ${retryAfter}s` }, retryAfter }));
    return true;
  };
}
