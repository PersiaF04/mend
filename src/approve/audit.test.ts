// The audit hook: signApproval is deterministic over the labelled payload, changes
// to a decision or any patch byte change the hash, an optional key upgrades it to
// HMAC, verifyReceipt accepts genuine receipts and rejects tampered ones, and
// makeAudit stores a receipt whose _id mirrors the approval's.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Approval, Fix } from "../core/types.ts";
import { makeAudit, signApproval, verifyReceipt, type ApprovalReceipt } from "./audit.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date("2025-12-14T09:00:00Z"),
};

const approval: Approval = {
  _id: "ap-1",
  fixId: "fix-1",
  proofId: "proof-1",
  decision: "approved",
  by: "persia",
  channel: "slack",
  decidedAt: new Date("2025-12-15T09:00:00Z"),
};

function memoryReceipts() {
  const docs = new Map<string, ApprovalReceipt>();
  return {
    docs,
    async insert(r: ApprovalReceipt) {
      docs.set(r._id, r);
    },
  };
}

test("same approval and fix always produce the same hash", () => {
  assert.equal(signApproval(approval, fix), signApproval({ ...approval }, { ...fix }));
});

test("changing a patch's before or after changes the hash", () => {
  const base = signApproval(approval, fix);
  const before = signApproval(approval, { ...fix, patches: [{ ...fix.patches[0], before: "invoice.sub" }] });
  const after = signApproval(approval, { ...fix, patches: [{ ...fix.patches[0], after: "invoice.other" }] });
  assert.notEqual(before, base);
  assert.notEqual(after, base);
});

test("a keyed (HMAC) hash differs from the unkeyed checksum", () => {
  assert.notEqual(signApproval(approval, fix, "secret"), signApproval(approval, fix));
});

test("verifyReceipt accepts a genuine receipt and rejects a tampered decision", () => {
  const receipt = { hash: signApproval(approval, fix, "secret") };
  assert.equal(verifyReceipt(approval, fix, receipt, "secret"), true);
  const flipped: Approval = { ...approval, decision: "rejected" };
  assert.equal(verifyReceipt(flipped, fix, receipt, "secret"), false);
  assert.equal(verifyReceipt(approval, fix, { hash: "00" }, "secret"), false);
});

test("makeAudit stores a receipt whose _id equals the approval's", async () => {
  const receipts = memoryReceipts();
  const audit = makeAudit(receipts, "secret");
  await audit(approval, fix);
  const receipt = receipts.docs.get("ap-1");
  assert.equal(receipt?._id, "ap-1");
  assert.equal(verifyReceipt(approval, fix, { hash: receipt?.hash ?? "" }, "secret"), true);
  assert.equal(receipt?.signedAt instanceof Date, true);
});
