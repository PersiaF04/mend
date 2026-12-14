// Lane 5 end-to-end: the whole decide → audit → apply → record chain in one test,
// through the REAL makeApprover and memoryStore with fakes only at the edges.
// Real:   makeApprover (approve.ts), memoryStore + ports (ports.ts), ApprovalSchema (core/types.ts).
// Fakes:  the three platform appliers and the audit sink — the sibling slices
//         (appliers.ts, audit.ts, …) are not merged yet, so these local fakes
//         implement the real FixApplier / AuditHook ports.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApprovalSchema, type Fix, type Platform } from "../core/types.ts";
import { makeApprover } from "./approve.ts";
import { memoryStore, type AuditHook, type FixApplier } from "./ports.ts";

// The fixture fix: one structural patch moving invoice.subscription to its new home.
const fix: Fix = {
  _id: "fix-int-1",
  workflowId: "wf-acme-n8n-send-invoice",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [
    { node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" },
  ],
  createdAt: new Date("2025-12-15T09:00:00Z"),
};

/** Fake at the platform edge: records every fix it was asked to apply. */
function fakeApplier(platform: Platform, ok: boolean, calls: Array<{ platform: Platform; fix: Fix }>): FixApplier {
  return {
    platform,
    async apply(f) {
      calls.push({ platform, fix: f });
      return { platform, ok, detail: ok ? undefined : `${platform} apply failed` };
    },
  };
}

/** Fake audit sink: records the (approval._id, fix._id) pairs the hook receives. */
function fakeAudit(seen: Array<{ approvalId: string; fixId: string }>): AuditHook {
  return async (approval, f) => {
    seen.push({ approvalId: approval._id, fixId: f._id });
  };
}

const threePlatforms = (calls: Array<{ platform: Platform; fix: Fix }>, failing?: Platform): FixApplier[] =>
  (["n8n", "make", "zapier"] as const).map((p) => fakeApplier(p, p !== failing, calls));

describe("lane 5 decide→audit→apply→record", () => {
  it("happy path: approval stored, all 3 platforms applied, appliedAt set, audit saw the same id", async () => {
    const calls: Array<{ platform: Platform; fix: Fix }> = [];
    const audited: Array<{ approvalId: string; fixId: string }> = [];
    const store = memoryStore();
    const approver = makeApprover({
      store,
      appliers: threePlatforms(calls),
      audit: fakeAudit(audited),
      newId: () => "ap-int-1",
      now: () => new Date("2025-12-15T10:00:00Z"),
    });
    const { approval, applied } = await approver.decide({
      fix,
      proofId: "proof-1",
      decision: "approved",
      by: "persia",
      channel: "slack",
    });
    // recorded
    const stored = await store.get("ap-int-1");
    assert.equal(approval._id, "ap-int-1");
    assert.equal(stored?.decision, "approved");
    assert.equal(stored?.channel, "slack");
    // applied on every platform, each saw the same fix
    assert.deepEqual(calls.map((c) => c.platform), ["n8n", "make", "zapier"]);
    assert.ok(calls.every((c) => c.fix._id === fix._id));
    assert.ok(applied.every((r) => r.ok));
    // appliedAt stamped on the returned doc and persisted
    assert.equal(approval.appliedAt?.toISOString(), "2025-12-15T10:00:00.000Z");
    assert.equal(stored?.appliedAt?.toISOString(), "2025-12-15T10:00:00.000Z");
    // audited with the same approval id that was stored
    assert.deepEqual(audited, [{ approvalId: "ap-int-1", fixId: "fix-int-1" }]);
  });

  it("partial platform failure: approval recorded but appliedAt stays unset (UI shows 2 of 3)", async () => {
    const calls: Array<{ platform: Platform; fix: Fix }> = [];
    const store = memoryStore();
    const approver = makeApprover({
      store,
      appliers: threePlatforms(calls, "make"),
      newId: () => "ap-int-2",
    });
    const { applied } = await approver.decide({
      fix,
      proofId: "proof-1",
      decision: "approved",
      by: "persia",
      channel: "app",
    });
    assert.deepEqual(applied.map((r) => r.ok), [true, false, true]);
    assert.equal(calls.length, 3); // every platform was still attempted
    const stored = await store.get("ap-int-2");
    assert.equal(stored?.decision, "approved"); // recorded
    assert.equal(stored?.appliedAt, undefined); // but not fully applied
  });

  it("rejection: decision recorded, zero apply calls", async () => {
    const calls: Array<{ platform: Platform; fix: Fix }> = [];
    const audited: Array<{ approvalId: string; fixId: string }> = [];
    const store = memoryStore();
    const approver = makeApprover({
      store,
      appliers: threePlatforms(calls),
      audit: fakeAudit(audited),
      newId: () => "ap-int-3",
    });
    const { approval, applied } = await approver.decide({
      fix,
      proofId: "proof-1",
      decision: "rejected",
      by: "persia",
      channel: "slack",
    });
    assert.equal(approval.decision, "rejected");
    assert.equal((await store.get("ap-int-3"))?.decision, "rejected");
    assert.equal(applied.length, 0);
    assert.equal(calls.length, 0); // never auto-applies
    assert.equal(audited.length, 1); // the decision itself was still audited
  });

  it("rollback: appliers receive the same patches with before/after swapped", async () => {
    const calls: Array<{ platform: Platform; fix: Fix }> = [];
    const approver = makeApprover({
      store: memoryStore(),
      appliers: threePlatforms(calls),
      newId: () => "ap-int-4",
    });
    const { approval } = await approver.decide({
      fix,
      proofId: "proof-1",
      decision: "approved",
      by: "persia",
      channel: "slack",
    });
    assert.equal(calls.length, 3);
    const results = await approver.rollback(approval, fix);
    assert.equal(results.length, 3);
    assert.equal(calls.length, 6); // every platform got the reverse apply too
    for (const call of calls.slice(3)) {
      const reversed = call.fix.patches[0];
      assert.equal(reversed.node, "Set deal");
      assert.equal(reversed.before, "invoice.parent.subscription_details.subscription");
      assert.equal(reversed.after, "invoice.subscription");
    }
  });

  it("boundary honesty: a 'phone' decision parses through the real ApprovalSchema and records channel 'phone'", async () => {
    const store = memoryStore();
    const approver = makeApprover({ store, appliers: [], newId: () => "ap-int-5" });
    const { approval } = await approver.decide({
      fix,
      proofId: "proof-1",
      decision: "approved",
      by: "persia",
      channel: "phone",
    });
    // The doc came through the real ApprovalSchema.parse inside decide; parse the
    // stored doc again to prove the schema itself accepts the channel end to end.
    assert.equal(approval.channel, "phone");
    const stored = await store.get("ap-int-5");
    assert.equal(ApprovalSchema.parse(stored).channel, "phone");
  });
});
