import { test } from "node:test";
import assert from "node:assert/strict";
import { ApprovalSchema, FailureSchema, FixSchema, InvestigationSchema, ProofSchema } from "./types.ts";

const base = { workflowId: "wf-acme-n8n-send-invoice", client: "Acme Gym", platform: "n8n" };

test("Failure keeps the verbatim error and its kind", () => {
  const failure = { _id: "fail-1", runId: "run-1", ...base, node: "Lookup member", kind: "error", message: "Cannot read properties of undefined (reading 'subscription')", occurredAt: "2026-12-15T10:00:00Z" };
  assert.equal(FailureSchema.parse(failure).kind, "error");
  assert.throws(() => FailureSchema.parse({ ...failure, kind: "boom" }));
});

test("Investigation needs an answer and a source URL", () => {
  const inv = { _id: "inv-1", question: "What replaced invoice.subscription?", answer: "invoice.parent.subscription_details.subscription", sourceUrl: "https://docs.stripe.com/changelog/basil", via: "recorded", foundAt: new Date() };
  assert.equal(InvestigationSchema.parse(inv).via, "recorded");
  assert.throws(() => InvestigationSchema.parse({ ...inv, sourceUrl: undefined }));
});

test("Fix needs at least one patch and a 1024-dim embedding if any", () => {
  const fix = { _id: "fix-1", workflowId: base.workflowId, kind: "structural", summary: "Read the subscription from invoice.parent", searchText: "stripe invoice.subscription removed basil", patches: [{ node: "Lookup member", before: "{{$json.subscription}}", after: "{{$json.parent?.type === 'subscription_details' ? $json.parent.subscription_details.subscription : null}}" }], createdAt: new Date() };
  assert.equal(FixSchema.parse(fix).approvedBy, undefined);
  assert.ok(FixSchema.parse({ ...fix, embedding: new Array(1024).fill(0) }));
  assert.throws(() => FixSchema.parse({ ...fix, patches: [] }));
  assert.throws(() => FixSchema.parse({ ...fix, embedding: [1, 2, 3] }));
  assert.throws(() => FixSchema.parse({ ...fix, kind: "clever" }));
});

test("Proof records per-run business checks", () => {
  const proof = { _id: "proof-1", fixId: "fix-1", workflowId: base.workflowId, mode: "offline", runs: [{ runId: "run-1", passed: false, checks: [{ name: "subscription id is not null", passed: false }] }], passed: 0, failed: 1, verdict: "red", createdAt: new Date() };
  assert.equal(ProofSchema.parse(proof).runs[0]?.checks[0]?.passed, false);
  assert.throws(() => ProofSchema.parse({ ...proof, verdict: "amber" }));
});

test("Approval records who decided, where", () => {
  const approval = { _id: "appr-1", fixId: "fix-1", proofId: "proof-1", decision: "approved", by: "Persia", channel: "slack", decidedAt: new Date() };
  assert.equal(ApprovalSchema.parse(approval).channel, "slack");
  assert.throws(() => ApprovalSchema.parse({ ...approval, channel: "email" }));
});

test("Match records which remembered fix matched and how it ranked (#161)", async () => {
  const { MatchSchema, ApprovalReceiptSchema } = await import("./types.ts");
  const match = { _id: "match-fail-1-fix-old-1", failureId: "fail-1", fixId: "fix-old-1", workflowId: "wf-bloom", label: "lexical #1 · semantic #2 → fused #1", ranks: { lexical: 1, semantic: 2 }, fused: 1, createdAt: "2026-12-15T10:00:00Z" };
  assert.ok(MatchSchema.parse(match).createdAt instanceof Date);
  assert.throws(() => MatchSchema.parse({ ...match, fixId: undefined }));
  assert.throws(() => MatchSchema.parse({ ...match, fused: 0 }));
  const receipt = { _id: "appr-1", hash: "a".repeat(64), signedAt: new Date() };
  assert.equal(ApprovalReceiptSchema.parse(receipt)._id, "appr-1");
  assert.throws(() => ApprovalReceiptSchema.parse({ ...receipt, hash: "nope" }));
});
