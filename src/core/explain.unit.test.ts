import { test } from "node:test";
import assert from "node:assert/strict";
import { planProblems, winningStages } from "./explain.ts";

const plan = (winningPlan: unknown, rejected: unknown[] = []) => ({ queryPlanner: { winningPlan, rejectedPlans: rejected } });

test("winningStages walks the winning plan, not the rejected ones", () => {
  const e = plan({ stage: "FETCH", inputStage: { stage: "IXSCAN" } }, [{ stage: "COLLSCAN" }]);
  assert.deepEqual(winningStages(e), ["FETCH", "IXSCAN"]);
  assert.deepEqual(planProblems(e), []);
});

test("a COLLSCAN or an in-memory SORT is a problem", () => {
  assert.match(planProblems(plan({ stage: "COLLSCAN" }))[0]!, /COLLSCAN/);
  const sorted = plan({ stage: "SORT", inputStage: { stage: "IXSCAN" } });
  assert.match(planProblems(sorted)[0]!, /SORT in winning plan: SORT > IXSCAN/);
  assert.deepEqual(planProblems(sorted, { allowSort: true }), []);
});

test("aggregate explains (time-series) are walked too", () => {
  const e = { stages: [{ $cursor: plan({ stage: "COLLSCAN" }) }] };
  assert.equal(planProblems(e).length, 1);
  assert.deepEqual(planProblems({}), ["no winning plan in explain output"]);
});
