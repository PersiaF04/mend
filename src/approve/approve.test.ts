// The approve service: decide() records an `approvals` doc on every channel, applies the fix
// across all platforms only on an explicit "approved", sets appliedAt only when every
// platform applied, and rollback() re-applies with before/after swapped.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fix } from "../core/types.ts";
import { makeApprover } from "./approve.ts";
import { memoryStore, type FixApplier } from "./ports.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date(),
};

const applier = (platform: "n8n" | "make" | "zapier", ok = true, calls: Fix[] = []): FixApplier => ({
  platform,
  async apply(f) {
    calls.push(f);
    return { platform, ok };
  },
});

const input = { fix, proofId: "proof-1", decision: "approved" as const, by: "persia", channel: "slack" as const };

test("approved records the approval, applies on every platform, and stamps appliedAt", async () => {
  const calls: Fix[] = [];
  const store = memoryStore();
  const approver = makeApprover({
    store,
    appliers: [applier("n8n", true, calls), applier("make", true, calls), applier("zapier", true, calls)],
    newId: () => "ap-1",
    now: () => new Date("2025-12-15T09:00:00Z"),
  });
  const { approval, applied } = await approver.decide(input);
  assert.equal(approval._id, "ap-1");
  assert.deepEqual(applied.map((r) => r.platform), ["n8n", "make", "zapier"]);
  assert.equal(calls.length, 3);
  assert.equal((await store.get("ap-1"))?.appliedAt?.toISOString(), "2025-12-15T09:00:00.000Z");
});

test("rejected records the decision and never touches a platform", async () => {
  const calls: Fix[] = [];
  const store = memoryStore();
  const approver = makeApprover({ store, appliers: [applier("n8n", true, calls)], newId: () => "ap-2" });
  const { approval, applied } = await approver.decide({ ...input, decision: "rejected", channel: "phone" });
  assert.equal(approval.decision, "rejected");
  assert.equal(applied.length, 0);
  assert.equal(calls.length, 0);
  assert.equal((await store.get("ap-2"))?.appliedAt, undefined);
});

test("a failing platform leaves appliedAt unset so the UI can say so", async () => {
  const store = memoryStore();
  const approver = makeApprover({ store, appliers: [applier("n8n"), applier("make", false)], newId: () => "ap-3" });
  const { applied } = await approver.decide(input);
  assert.deepEqual(applied.map((r) => r.ok), [true, false]);
  assert.equal((await store.get("ap-3"))?.appliedAt, undefined);
});

test("rollback re-applies each patch with before and after swapped", async () => {
  const calls: Fix[] = [];
  const approver = makeApprover({ store: memoryStore(), appliers: [applier("n8n", true, calls)] });
  const { approval } = await approver.decide(input);
  await approver.rollback(approval, fix);
  const reversed = calls[1].patches[0];
  assert.equal(reversed.before, fix.patches[0].after);
  assert.equal(reversed.after, fix.patches[0].before);
});
