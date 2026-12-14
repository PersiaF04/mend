/**
 * Approvals audit log (slice e): every approval decision gets a hash-signed
 * receipt. The digest covers a labelled, canonical payload — the approval's
 * identity, decision and the exact patch bytes it decided on — so a receipt
 * detects any later tampering with either document.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Approval, Fix } from "../core/types.ts";
import type { AuditHook } from "./ports.ts";

/**
 * Hex digest of the labelled canonical payload. With `key` it is HMAC-SHA256
 * (a real signature); without one it degrades honestly to a plain SHA-256
 * checksum, which still catches tampering but doesn't prove who signed.
 */
export function signApproval(approval: Approval, fix: Fix, key?: string): string {
  const payload = JSON.stringify({
    v: "mend-approval/v1",
    approvalId: approval._id,
    fixId: approval.fixId,
    proofId: approval.proofId,
    decision: approval.decision,
    by: approval.by,
    channel: approval.channel,
    decidedAt: approval.decidedAt.toISOString(),
    patches: fix.patches.map((p) => ({ node: p.node, before: p.before, after: p.after })),
  });
  if (key) return createHmac("sha256", key).update(payload).digest("hex");
  return createHash("sha256").update(payload).digest("hex");
}

/** One row of the audit log: the receipt's id mirrors the approval it signs. */
export type ApprovalReceipt = {
  _id: string;
  hash: string;
  signedAt: Date;
};

/** An `AuditHook` that signs each approval and stores its receipt. */
export function makeAudit(
  receipts: { insert(r: ApprovalReceipt): Promise<void> },
  key?: string,
): AuditHook {
  return async (approval, fix) => {
    await receipts.insert({ _id: approval._id, hash: signApproval(approval, fix, key), signedAt: new Date() });
  };
}

/** Recompute the digest and compare in constant time; a length difference is already a mismatch. */
export function verifyReceipt(approval: Approval, fix: Fix, receipt: { hash: string }, key?: string): boolean {
  const expected = Buffer.from(signApproval(approval, fix, key), "utf8");
  const actual = Buffer.from(receipt.hash, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}
