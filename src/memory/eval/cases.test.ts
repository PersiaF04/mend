import { test } from "node:test";
import assert from "node:assert/strict";
import { EVAL_CASES, EVAL_FIXES, evalFailure } from "./cases.ts";

test("the eval set has 30 labelled pairs, each with exactly one stored fix", () => {
  assert.equal(EVAL_CASES.length, 30);
  const ids = new Set(EVAL_FIXES.map((f) => f._id));
  assert.equal(ids.size, EVAL_FIXES.length, "fix ids are unique");
  for (const c of EVAL_CASES) assert.ok(ids.has(`fix-${c.id}`), c.id);
  assert.ok(EVAL_FIXES.length > EVAL_CASES.length, "distractors are in the memory too");
});

test("both Stripe Basil pairs are in the set", () => {
  const pairs = EVAL_CASES.map((c) => `${c.from} -> ${c.to}`);
  assert.ok(pairs.includes("invoice.subscription -> invoice.parent.subscription_details.subscription"));
  assert.ok(pairs.includes("subscription.current_period_end -> items.data[].current_period_end"));
});

test("a query never contains the answer, and path-less cases send no field path", () => {
  for (const c of EVAL_CASES) {
    const f = evalFailure(c);
    if (c.to !== "null") assert.ok(!f.message.includes(c.to), `${c.id} leaks its replacement`);
    assert.equal(f.fieldPath, c.path ? c.from : undefined);
  }
  assert.ok(EVAL_CASES.filter((c) => !c.path).length >= 10, "at least a third need meaning, not tokens");
});
