/**
 * Phone-approve links (lane 5): the phone page opens a link the app signed with
 * an HMAC so the endpoint can trust the fix/proof pair without a login.
 * Signature input is the JSON array `["mend-phone/v3", fixId, proofId, expires epoch ms, nonce]`,
 * so no text can move between fields (#554).
 * Each link carries a random nonce that the endpoint consumes once (#205), so a
 * leaked link can't approve or reject twice.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Db } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";

function sign(key: string, fixId: string, proofId: string, expires: number, nonce: string): string {
  return createHmac("sha256", key).update(JSON.stringify(["mend-phone/v3", fixId, proofId, expires, nonce])).digest("hex");
}

export function issuePhoneLink({
  fixId,
  proofId,
  baseUrl,
  key,
  ttlMs = 15 * 60_000,
  now = () => new Date(),
}: {
  fixId: string;
  proofId: string;
  baseUrl: string;
  key: string;
  ttlMs?: number;
  now?: () => Date;
}): string {
  const expires = now().getTime() + ttlMs;
  const n = randomBytes(16).toString("base64url");
  const s = sign(key, fixId, proofId, expires, n);
  return `${baseUrl}/approve.html?f=${encodeURIComponent(fixId)}&p=${encodeURIComponent(proofId)}&t=${expires}&n=${n}&s=${s}`;
}

export interface PhoneLinkCheck {
  ok: boolean;
  fixId?: string;
  proofId?: string;
  nonce?: string;
  expires?: number;
  reason?: "expired" | "bad-signature" | "malformed";
}

/** Never throws: every failure is an `{ok:false}` with a reason. */
export function verifyPhoneLink(
  query: Record<string, string | undefined> | URLSearchParams,
  key: string,
  now = () => new Date(),
): PhoneLinkCheck {
  const get = (name: string) =>
    query instanceof URLSearchParams ? (query.get(name) ?? undefined) : query[name];
  const f = get("f");
  const p = get("p");
  const t = get("t");
  const s = get("s");
  const n = get("n");
  const expires = Number(t);
  if (!f || !p || !t || !s || !n || !Number.isFinite(expires)) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(sign(key, f, p, expires, n));
  const given = Buffer.from(s);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return { ok: false, reason: "bad-signature" };
  if (expires <= now().getTime()) return { ok: false, reason: "expired" };
  return { ok: true, fixId: f, proofId: p, nonce: n, expires };
}

/** Records a link's nonce as used; false when it was used before. */
export interface PhoneNonces {
  consume(nonce: string, link: { fixId: string; proofId: string; expires: number }): Promise<boolean>;
}

export function memoryNonces(): PhoneNonces {
  const used = new Set<string>();
  return { consume: async (n) => !used.has(n) && !!used.add(n) };
}

/** Atlas-backed (#88: no state in the function): a unique _id per nonce, dropped by a TTL index after expiry. */
export function mongoNonces(db: Db): PhoneNonces {
  const col = db.collection<{ _id: string; fixId: string; proofId: string; expiresAt: Date }>(COLLECTIONS.phoneLinkNonces);
  let indexed: Promise<unknown> | undefined;
  return {
    async consume(nonce, { fixId, proofId, expires }) {
      await (indexed ??= col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }));
      try {
        await col.insertOne({ _id: nonce, fixId, proofId, expiresAt: new Date(expires) });
        return true;
      } catch (err) {
        if ((err as { code?: number }).code === 11000) return false;
        throw err;
      }
    },
  };
}
