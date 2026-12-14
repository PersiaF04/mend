import { createHmac, timingSafeEqual } from "node:crypto";
import type { Collection, Db } from "mongodb";

/** Header names the n8n, Make and Zapier recipes send (docs/integrations/). */
export const SIGNATURE_HEADER = "x-mend-signature";
export const TIMESTAMP_HEADER = "x-mend-timestamp";
export const NONCE_HEADER = "x-mend-nonce";
/** A signed request older or newer than this is refused. */
export const REPLAY_WINDOW_MS = 5 * 60_000;

/** Remembers nonces until they expire; `claim` is true only the first time a nonce is seen. */
export interface NonceStore {
  claim(nonce: string, expiresAt: Date): Promise<boolean>;
}

/** The string both sides sign: binds the body to its timestamp and nonce. */
export const signedPayload = (timestamp: string, nonce: string, rawBody: string) => `${timestamp}.${nonce}.${rawBody}`;

/** `sha256=<hex>`, as the recipes send it. */
export function sign(secret: string, timestamp: string, nonce: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(signedPayload(timestamp, nonce, rawBody)).digest("hex")}`;
}

export type Verdict = { ok: true; nonce: string } | { ok: false; status: 401 | 503; reason: string };

type Headers = Record<string, string | string[] | undefined>;
const header = (h: Headers, name: string) => {
  const v = h[name];
  return Array.isArray(v) ? v[0] : v;
};

/** Constant time for equal-length inputs; different lengths fail without comparing. */
function sameSignature(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Checks a signed webhook: the secret is set, the timestamp is within 5 minutes, the HMAC
 * matches the raw body, and the nonce is new. Verify before parsing: the signature covers bytes.
 * The nonce is claimed last, so a forged request can't burn a real sender's nonce.
 */
export async function verifyWebhook(opts: {
  headers: Headers;
  rawBody: string;
  secret: string | undefined;
  nonces: NonceStore;
  now?: number;
}): Promise<Verdict> {
  const { headers, rawBody, secret, nonces, now = Date.now() } = opts;
  if (!secret) return { ok: false, status: 503, reason: "webhook secret is not configured" };
  const signature = header(headers, SIGNATURE_HEADER);
  const timestamp = header(headers, TIMESTAMP_HEADER);
  const nonce = header(headers, NONCE_HEADER);
  if (!signature || !timestamp || !nonce) return { ok: false, status: 401, reason: "missing signature headers" };
  if (!/^\d{9,11}$/.test(timestamp)) return { ok: false, status: 401, reason: "bad timestamp" };
  const sentAt = Number(timestamp) * 1000;
  if (Math.abs(now - sentAt) > REPLAY_WINDOW_MS) return { ok: false, status: 401, reason: "timestamp outside the 5-minute window" };
  if (!/^[\w.:-]{8,128}$/.test(nonce)) return { ok: false, status: 401, reason: "bad nonce" };
  if (!sameSignature(signature, sign(secret, timestamp, nonce, rawBody))) return { ok: false, status: 401, reason: "bad signature" };
  // Keep the nonce until the timestamp can no longer pass the window check.
  if (!(await nonces.claim(nonce, new Date(sentAt + REPLAY_WINDOW_MS)))) return { ok: false, status: 401, reason: "replayed nonce" };
  return { ok: true, nonce };
}

/** For local runs and tests: one process's memory, swept on each claim. */
export function memoryNonceStore(clock: () => number = Date.now): NonceStore {
  const seen = new Map<string, number>();
  return {
    async claim(nonce, expiresAt) {
      const now = clock();
      for (const [n, exp] of seen) if (exp <= now) seen.delete(n);
      if (seen.has(nonce)) return false;
      seen.set(nonce, expiresAt.getTime());
      return true;
    },
  };
}

interface NonceDoc { _id: string; expiresAt: Date }

/** For Vercel: instances share nothing, so nonces live in Atlas; a TTL index deletes them. */
export function mongoNonceStore(db: Db, name = "webhook_nonces"): NonceStore {
  const coll: Collection<NonceDoc> = db.collection<NonceDoc>(name);
  let indexed: Promise<unknown> | undefined;
  return {
    async claim(nonce, expiresAt) {
      indexed ??= coll.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      await indexed;
      try {
        await coll.insertOne({ _id: nonce, expiresAt });
        return true;
      } catch (e) {
        if ((e as { code?: number }).code === 11000) return false;
        throw e;
      }
    },
  };
}
