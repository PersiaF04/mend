/**
 * Signed share links (#385). The token names a stored share and its expiry, signed with
 * HMAC-SHA256 under a key derived from MEND_SESSION_SECRET for this purpose only, so a
 * share token can never pass as a session cookie or invite, nor the other way round.
 * The stored row is what makes a link revocable.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const ShareKindSchema = z.enum(["report", "proof"]);
export const ShareSchema = z.object({
  _id: z.string(),
  workspaceId: z.string(),
  kind: ShareKindSchema,
  /** A client id for a report, a proof id for a proof. */
  targetId: z.string(),
  month: z.string().optional(),
  createdBy: z.string(),
  createdAt: z.date(),
  expiresAt: z.date(),
  revokedAt: z.date().optional(),
});
export type Share = z.infer<typeof ShareSchema>;

export const MIN_TTL = 60;
export const MAX_TTL = 30 * 86_400;
export const DEFAULT_TTL = 7 * 86_400;

const key = (secret: string) => createHmac("sha256", secret).update("mend/share/v1").digest();
const mac = (body: string, secret: string) => createHmac("sha256", key(secret)).update(body).digest("base64url");

export function signShare(shareId: string, expiresAt: Date, secret: string): string {
  const body = Buffer.from(JSON.stringify({ s: shareId, e: Math.floor(expiresAt.getTime() / 1000) })).toString("base64url");
  return `${body}.${mac(body, secret)}`;
}

/** The share id if the signature matches and the link hasn't expired, else null. */
export function verifyShare(token: string, secret: string, now = new Date()): string | null {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const { s, e } = JSON.parse(Buffer.from(body, "base64url").toString()) as { s?: unknown; e?: unknown };
    if (typeof s !== "string" || typeof e !== "number" || e * 1000 <= now.getTime()) return null;
    return s;
  } catch {
    return null;
  }
}
