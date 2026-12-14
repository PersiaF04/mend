/**
 * Slack request signing (lane 5): every interactivity POST carries
 * `x-slack-signature` = "v0=" + hex(HMAC-SHA256(signing secret, `v0:${ts}:${body}`)).
 * The timestamp is checked first so old requests (replays) are rejected before
 * the compare; the compare is constant-time. Never throws — bad input is a no.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySlackSignature(
  secret: string,
  timestamp: string,
  rawBody: string,
  signature: string,
  opts?: { now?: Date; windowSec?: number },
): boolean {
  try {
    const windowSec = opts?.windowSec ?? 300;
    const now = opts?.now ?? new Date();
    const ts = Number(timestamp);
    if (!Number.isFinite(ts)) return false;
    if (Math.abs(now.getTime() / 1000 - ts) > windowSec) return false;
    const expected =
      "v0=" + createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex");
    const given = Buffer.from(signature);
    const want = Buffer.from(expected);
    return given.length === want.length && timingSafeEqual(given, want);
  } catch {
    return false;
  }
}
