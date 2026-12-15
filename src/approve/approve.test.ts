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

test("rollback stamps rolledBackAt only when every platform took the reverse patch (#658)", async () => {
  const store = memoryStore();
  const ok = makeApprover({ store, appliers: [applier("n8n")], newId: () => "ap-rb", now: () => new Date("2026-12-15T21:00:00Z") });
  const { approval } = await ok.decide(input);
  await ok.rollback(approval, fix);
  assert.equal((await store.get("ap-rb"))?.rolledBackAt?.toISOString(), "2026-12-15T21:00:00.000Z");

  const failing = makeApprover({ store, appliers: [applier("n8n", false)], newId: () => "ap-rb2" });
  const second = await failing.decide(input);
  await failing.rollback(second.approval, fix);
  assert.equal((await store.get("ap-rb2"))?.rolledBackAt, undefined);
});

test("the approval carries the fix's workspace (#291)", async () => {
  const approver = makeApprover({ store: memoryStore(), newId: () => "ap-ws" });
  const { approval } = await approver.decide({ ...input, fix: { ...fix, workspaceId: "ws-a" } });
  assert.equal(approval.workspaceId, "ws-a");
});
