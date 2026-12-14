// The reject path: recordRejection stores why a fix was turned down, outcomeText gives
// every channel the same plain-words line, and a rejection flows through decide() without
// any platform being touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Approval, Fix } from "../core/types.ts";
import { makeApprover } from "./approve.ts";
import { memoryStore, type ApplyResult, type FixApplier } from "./ports.ts";
import { memoryRejectionStore, outcomeText, recordRejection } from "./reject.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date(),
};

const approval = (over: Partial<Approval> = {}): Approval => ({
  _id: "ap-1",
  fixId: fix._id,
  proofId: "proof-1",
  decision: "rejected",
  by: "persia",
  channel: "slack",
  decidedAt: new Date("2025-12-15T09:00:00Z"),
  ...over,
});

test("recordRejection stores the reason, the decider and the approval it belongs to", async () => {
  const store = memoryRejectionStore();
  const rejection = await recordRejection(store, approval(), "not during freeze week", () => new Date("2025-12-15T10:00:00Z"));
  assert.equal(rejection._id, "rej-ap-1");
  assert.equal(rejection.approvalId, "ap-1");
  assert.equal(rejection.reason, "not during freeze week");
  assert.equal(rejection.by, "persia");
  assert.equal(rejection.rejectedAt.toISOString(), "2025-12-15T10:00:00.000Z");
  assert.deepEqual(await store.get("rej-ap-1"), rejection);
});

test("recordRejection works without a reason", async () => {
  const store = memoryRejectionStore();
  const rejection = await recordRejection(store, approval({ _id: "ap-2" }));
  assert.equal(rejection.reason, undefined);
  assert.equal((await store.get("rej-ap-2"))?.approvalId, "ap-2");
});

test("outcomeText for a rejection says nothing was changed", () => {
  const line = outcomeText(approval());
  assert.equal(line, "Rejected by persia — nothing was changed.");
  assert.match(line, /nothing was changed/);
});

test("outcomeText for an all-ok approval says the fix is live on every platform", () => {
  const applied: ApplyResult[] = [
    { platform: "n8n", ok: true },
    { platform: "make", ok: true },
    { platform: "zapier", ok: true },
  ];
  const line = outcomeText(approval({ decision: "approved" }), applied);
  assert.equal(line, "Approved by persia — the fix is live on 3 platforms.");
  assert.match(line, /live on 3 platforms/);
});

test("outcomeText for a partial apply names the platforms that need a retry", () => {
  const applied: ApplyResult[] = [
    { platform: "n8n", ok: true },
    { platform: "make", ok: false },
    { platform: "zapier", ok: false },
  ];
  const line = outcomeText(approval({ decision: "approved" }), applied);
  assert.equal(line, "Approved by persia — 1 of 3 platforms updated; make and zapier need a retry.");
  assert.match(line, /1 of 3 platforms updated/);
});

test("a rejection flows: decide records the approval, recordRejection the note, and no platform is touched", async () => {
  const calls: Fix[] = [];
  const store = memoryStore();
  const rejections = memoryRejectionStore();
  const counting: FixApplier = {
    platform: "n8n",
    async apply(f) {
      calls.push(f);
      return { platform: "n8n", ok: true };
    },
  };
  const approver = makeApprover({ store, appliers: [counting], newId: () => "ap-9" });
  const { approval: decided, applied } = await approver.decide({
    fix,
    proofId: "proof-1",
    decision: "rejected",
    by: "persia",
    channel: "app",
  });
  const rejection = await recordRejection(rejections, decided, "client asked to hold off");
  assert.equal(decided.decision, "rejected");
  assert.equal(applied.length, 0);
  assert.equal(calls.length, 0);
  assert.equal((await store.get("ap-9"))?.decision, "rejected");
  assert.equal((await rejections.get(rejection._id))?.reason, "client asked to hold off");
  assert.match(outcomeText(decided, applied), /nothing was changed/);
});
