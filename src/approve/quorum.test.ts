// The two-person approval quorum (issue #45): the first "approved" only records a
// pending slot and never calls the inner approver; a second approval by a
// different person applies the fix and clears the slot; the same person can't be
// their own second. Rejections always go straight through, and required=1
// bypasses the quorum entirely.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Approval, Fix } from "../core/types.ts";
import type { DecideInput } from "./approve.ts";
import { makeQuorum, memoryQuorumStore } from "./quorum.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date(),
};

const input: DecideInput = { fix, proofId: "proof-1", decision: "approved", by: "persia", channel: "slack" };

const approvalFor = (i: DecideInput): Approval => ({
  _id: `ap-${i.by}`,
  fixId: i.fix._id,
  proofId: i.proofId,
  decision: i.decision,
  by: i.by,
  channel: i.channel,
  decidedAt: new Date("2025-12-15T09:00:00Z"),
});

/** A counting fake approver: records every decide call so tests can check it wasn't called. */
const fakeApprover = (calls: DecideInput[]) => ({
  async decide(i: DecideInput) {
    calls.push(i);
    return { approval: approvalFor(i), applied: [] };
  },
});

const NOW = new Date("2025-12-15T09:00:00Z");

test("a first approval records a pending slot and does not call the inner approver", async () => {
  const calls: DecideInput[] = [];
  const store = memoryQuorumStore();
  const quorum = makeQuorum({
    approver: fakeApprover(calls),
    store,
    newId: () => "ap-pending-1",
    now: () => NOW,
  });
  const result = await quorum.decide(input);
  assert.equal(calls.length, 0);
  assert.equal(result.pending, true);
  assert.equal(result.needed, 1);
  assert.equal(result.approval, undefined);
  const pending = await store.get(fix._id);
  assert.equal(pending?.firstBy, "persia");
  assert.equal(pending?.approvalId, "ap-pending-1");
  assert.equal(pending?.firstAt.toISOString(), "2025-12-15T09:00:00.000Z");
});

test("a second approval by a different person calls the inner approver and clears the pending slot", async () => {
  const calls: DecideInput[] = [];
  const store = memoryQuorumStore();
  const quorum = makeQuorum({ approver: fakeApprover(calls), store });
  await quorum.decide(input);
  const result = await quorum.decide({ ...input, by: "sam", channel: "app" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].by, "sam");
  assert.equal(result.pending, false);
  assert.equal(result.approval?.by, "sam");
  assert.equal(await store.get(fix._id), undefined);
});

test("the same person cannot be their own second approver", async () => {
  const calls: DecideInput[] = [];
  const store = memoryQuorumStore();
  const quorum = makeQuorum({ approver: fakeApprover(calls), store });
  await quorum.decide(input);
  const result = await quorum.decide({ ...input, channel: "phone" });
  assert.equal(calls.length, 0);
  assert.equal(result.pending, true);
  assert.equal(result.needed, 1);
  assert.equal(result.samePerson, true);
  assert.notEqual(await store.get(fix._id), undefined);
});

test("a rejection goes straight through to the inner approver", async () => {
  const calls: DecideInput[] = [];
  const store = memoryQuorumStore();
  const quorum = makeQuorum({ approver: fakeApprover(calls), store });
  const result = await quorum.decide({ ...input, decision: "rejected" });
  assert.equal(calls.length, 1);
  assert.equal(result.pending, false);
  assert.equal(result.approval?.decision, "rejected");
  assert.equal(await store.get(fix._id), undefined);
});

test("required=1 bypasses the quorum and applies on the first approval", async () => {
  const calls: DecideInput[] = [];
  const store = memoryQuorumStore();
  const quorum = makeQuorum({ approver: fakeApprover(calls), store, required: 1 });
  const result = await quorum.decide(input);
  assert.equal(calls.length, 1);
  assert.equal(result.pending, false);
  assert.equal(result.approval?.by, "persia");
  assert.equal(await store.get(fix._id), undefined);
});
