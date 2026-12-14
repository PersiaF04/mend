/**
 * Phone-approve links (lane 5): the phone page opens a link the app signed with
 * an HMAC so the endpoint can trust the fix/proof pair without a login.
 * Signature input is `mend-phone/v1:<fixId>:<proofId>:<expires epoch ms>`.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function sign(key: string, fixId: string, proofId: string, expires: number): string {
  return createHmac("sha256", key).update(`mend-phone/v1:${fixId}:${proofId}:${expires}`).digest("hex");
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
  const s = sign(key, fixId, proofId, expires);
  return `${baseUrl}/approve.html?f=${encodeURIComponent(fixId)}&p=${encodeURIComponent(proofId)}&t=${expires}&s=${s}`;
}

export interface PhoneLinkCheck {
  ok: boolean;
  fixId?: string;
  proofId?: string;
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
  const expires = Number(t);
  if (!f || !p || !t || !s || !Number.isFinite(expires)) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(sign(key, f, p, expires));
  const given = Buffer.from(s);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return { ok: false, reason: "bad-signature" };
  if (expires <= now().getTime()) return { ok: false, reason: "expired" };
  return { ok: true, fixId: f, proofId: p };
}
