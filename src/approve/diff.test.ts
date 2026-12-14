// The apply diff record: buildDiff crosses the fix's patches with the per-platform
// apply results into one doc per approval (one AppliedPatch per platform × patch,
// ok copied from that platform's result), makeDiffRecorder persists it under
// diff-<approvalId>, and markRolledBack stamps rolledBackAt for the rollback wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fix } from "../core/types.ts";
import type { ApplyResult } from "./ports.ts";
import { buildDiff, makeDiffRecorder, markRolledBack, memoryDiffStore } from "./diff.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-1",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date("2025-12-14T09:00:00Z"),
};

test("2 platforms x 1 patch yields 2 AppliedPatch rows with before/after and per-platform ok", () => {
  const results: ApplyResult[] = [
    { platform: "n8n", ok: true },
    { platform: "make", ok: true },
  ];
  const diff = buildDiff("ap-1", fix, results, { now: () => new Date("2025-12-15T09:00:00Z") });
  assert.equal(diff._id, "diff-ap-1");
  assert.equal(diff.approvalId, "ap-1");
  assert.equal(diff.appliedAt.toISOString(), "2025-12-15T09:00:00.000Z");
  assert.equal(diff.applied.length, 2);
  assert.deepEqual(diff.applied[0], {
    platform: "n8n",
    node: "Set deal",
    before: "invoice.subscription",
    after: "invoice.parent.subscription_details.subscription",
    ok: true,
  });
  assert.deepEqual(diff.applied[1], { ...diff.applied[0], platform: "make" });
});

test("one platform x 2 patches yields a row per patch for that platform", () => {
  const twoPatches: Fix = {
    ...fix,
    patches: [
      { node: "Set deal", before: "a", after: "b" },
      { node: "Send invoice", before: "c", after: "d" },
    ],
  };
  const diff = buildDiff("ap-1", twoPatches, [{ platform: "zapier", ok: true }]);
  assert.deepEqual(
    diff.applied.map((p) => [p.platform, p.node]),
    [
      ["zapier", "Set deal"],
      ["zapier", "Send invoice"],
    ],
  );
});

test("a failing platform marks only its rows ok:false", () => {
  const results: ApplyResult[] = [
    { platform: "n8n", ok: true },
    { platform: "make", ok: false, detail: "api 401" },
  ];
  const diff = buildDiff("ap-1", fix, results);
  assert.deepEqual(
    diff.applied.map((p) => [p.platform, p.ok]),
    [
      ["n8n", true],
      ["make", false],
    ],
  );
});

test("makeDiffRecorder inserts the built diff under diff-<approvalId>", async () => {
  const store = memoryDiffStore();
  const record = makeDiffRecorder(store);
  const diff = await record("ap-1", fix, [{ platform: "n8n", ok: true }]);
  assert.equal(diff._id, "diff-ap-1");
  assert.deepEqual(store.get("diff-ap-1"), diff);
});

test("markRolledBack sets rolledBackAt on the stored diff", async () => {
  const store = memoryDiffStore();
  await makeDiffRecorder(store)("ap-1", fix, [{ platform: "n8n", ok: true }]);
  await markRolledBack(store, "ap-1", () => new Date("2025-12-15T10:00:00Z"));
  assert.equal(store.get("diff-ap-1")?.rolledBackAt?.toISOString(), "2025-12-15T10:00:00.000Z");
});
