import { test } from "node:test";
import assert from "node:assert/strict";
import { judge, learnChecks, type Check } from "./checks.ts";
import { replay, type RecordedInput } from "./replay.ts";

const runs: RecordedInput[] = [
  { runId: "r1", input: { invoice: { id: "in_1", total: 4900, parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } } } },
  { runId: "r2", input: { invoice: { id: "in_2", total: 1200, parent: null } } },
];
const checks: Check[] = [
  { kind: "equalsInput", field: "amount", path: "invoice.total" },
  { kind: "notNullWhen", field: "subscriptionId", when: { path: "invoice.parent.type", equals: "subscription_details" } },
  { kind: "unique", field: "invoiceId" },
];

test("the silent-wrong-data catch: success that writes a null subscription id is red", () => {
  const old = { amount: { path: "invoice.total" }, invoiceId: { path: "invoice.id" }, subscriptionId: { path: "invoice.subscription" } };
  const [sub, oneOff] = judge(replay(old, runs), runs, checks);
  assert.equal(sub.status, "success");
  assert.equal(sub.verdict, "red");
  assert.equal(sub.silentWrongData, true);
  assert.match(sub.failures[0].message, /subscriptionId is null/);
  assert.equal(oneOff.verdict, "green", "a one-off invoice has no subscription to link");
});

test("an errored run is red but not silent", () => {
  const [, oneOff] = judge(replay({ s: { path: "invoice.parent.subscription_details.subscription" } }, runs), runs, []);
  assert.equal(oneOff.verdict, "red");
  assert.equal(oneOff.silentWrongData, false);
});

test("amount mismatch and duplicate records fail", () => {
  const bad = { amount: { literal: 1200 }, invoiceId: { literal: "in_x" }, subscriptionId: { literal: "sub_1" } };
  const [first, second] = judge(replay(bad, runs), runs, checks);
  assert.deepEqual(first.failures.map((f) => f.check.kind), ["equalsInput"]);
  assert.deepEqual(second.failures.map((f) => f.check.kind), ["unique"]);
});

test("learnChecks keeps only fields that were never null", () => {
  const learned = learnChecks([
    { amount: 1, customerId: "c1", subscriptionId: "s1" },
    { amount: 2, customerId: "c2", subscriptionId: null },
  ]);
  assert.deepEqual(learned, [{ kind: "notNull", field: "amount" }, { kind: "notNull", field: "customerId" }]);
  assert.deepEqual(learnChecks([]), []);
});

test("#487: a string built from a removed read ('renew-' + undefined) counts as missing", () => {
  const sub = [runs[0]!];
  const concat = { subscriptionId: { literal: "renew-undefined" } };
  const [red] = judge(replay(concat, sub), sub, [checks[1]!, { kind: "notNull", field: "subscriptionId" }]);
  assert.equal(red.verdict, "red");
  assert.equal(red.silentWrongData, true);
  assert.match(red.failures[0]!.message, /subscriptionId is "renew-undefined"/);
  assert.equal(red.failures.length, 2);
  for (const ok of ["renew-sub_1", "nullable-plan", "Undefined Corp"]) {
    const [green] = judge(replay({ subscriptionId: { literal: ok } }, sub), sub, [checks[1]!]);
    assert.equal(green.verdict, "green", ok);
  }
});

test("#487: arithmetic on a removed read (undefined / 100 is NaN) counts as missing", () => {
  const sub = [runs[0]!];
  const [red] = judge(replay({ amount: { literal: Number.NaN } }, sub), sub, [{ kind: "notNull", field: "amount" }]);
  assert.equal(red.verdict, "red");
  assert.match(red.failures[0]!.message, /amount is NaN/);
  const [zero] = judge(replay({ amount: { literal: 0 } }, sub), sub, [{ kind: "notNull", field: "amount" }]);
  assert.equal(zero.verdict, "green", "0 is a real amount");
});
