/**
 * Property tests for the two-person quorum (#45, #539): over any sequence of
 * decisions on one fix, the fix applies at most once, only after two different
 * people approved, and never after anyone rejected it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import type { Fix } from "../core/types.ts";
import type { DecideInput } from "./approve.ts";
import { makeQuorum, memoryQuorumStore } from "./quorum.ts";

const fix = { _id: "fix-1", workflowId: "wf-1", kind: "structural", summary: "s", searchText: "s", patches: [], createdAt: new Date() } as unknown as Fix;
const step = fc.record({ decision: fc.constantFrom<DecideInput["decision"]>("approved", "rejected"), by: fc.constantFrom("persia", "sam", "kai") });

test("property: the quorum applies at most once, after two different approvers, and never after a rejection", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 6 }), async (steps) => {
      const applied: DecideInput[] = [];
      const quorum = makeQuorum({
        store: memoryQuorumStore(),
        approver: { async decide(i) { if (i.decision === "approved") applied.push(i); return { approval: {} as never, applied: [] }; } },
      });
      const seen: { decision: string; by: string }[] = [];
      let appliedAt = -1;
      for (const s of steps) {
        const r = await quorum.decide({ fix, proofId: "proof-1", channel: "slack", ...s });
        seen.push(s);
        if (appliedAt >= 0) assert.equal(r.closed, "approved", "decided once: later decisions are no-ops");
        else if (applied.length) appliedAt = seen.length;
      }
      assert.ok(applied.length <= 1, "applied at most once");
      if (appliedAt < 0) return;
      const before = seen.slice(0, appliedAt);
      assert.ok(!before.some((d) => d.decision === "rejected"), `applied after a rejection: ${JSON.stringify(before)}`);
      assert.ok(new Set(before.filter((d) => d.decision === "approved").map((d) => d.by)).size >= 2, "two different approvers");
    }),
    { numRuns: 300 },
  );
});
