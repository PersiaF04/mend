/**
 * POST /api/approvals/phone (#299): a phone has no session or token, so it carries the
 * HMAC-signed, single-use link the app sent (approve/phoneLink.ts). The link's ids are
 * trusted, never the body's, and its nonce is spent in Atlas so a leaked link works once.
 */
import { verifyPhoneLink, type PhoneNonces } from "../approve/phoneLink.ts";
import { HttpError } from "./routes.ts";

/** `link` may be the full signed URL or only its query string. */
const queryOf = (link: string): URLSearchParams => {
  try {
    return new URL(link).searchParams;
  } catch {
    return new URLSearchParams(link);
  }
};

export function phoneApprover(o: {
  key: string;
  nonces: PhoneNonces;
  approve(input: { proofId: string; by: string; channel: "phone" }): Promise<unknown>;
  now?: () => Date;
}) {
  return async ({ link, by }: { link: string; by: string }): Promise<unknown> => {
    const check = verifyPhoneLink(queryOf(link), o.key, o.now);
    if (!check.ok) throw new HttpError(401, check.reason === "expired" ? "link expired" : "link is invalid");
    const used = !(await o.nonces.consume(check.nonce!, { fixId: check.fixId!, proofId: check.proofId!, expires: check.expires! }));
    if (used) throw new HttpError(409, "link already used");
    return o.approve({ proofId: check.proofId!, by, channel: "phone" });
  };
}
