import { test } from "node:test";
import assert from "node:assert/strict";
import { evalExpr, readPath, type Mapping } from "./expr.ts";
import { replay } from "./replay.ts";

const subInvoice = { invoice: { total: 4900, parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } } };
const oneOff = { invoice: { total: 1200, parent: null } };

test("readPath throws like JavaScript on a null parent", () => {
  assert.equal(readPath(subInvoice, "invoice.total"), 4900);
  assert.equal(readPath(subInvoice, "invoice.subscription"), undefined);
  assert.throws(() => readPath(oneOff, "invoice.parent.subscription_details"), /Cannot read properties of null/);
});

test("an if guard reads its path safely", () => {
  const expr = {
    if: { path: "invoice.parent.type", equals: "subscription_details" },
    then: { path: "invoice.parent.subscription_details.subscription" },
    else: { literal: null },
  };
  assert.equal(evalExpr(expr, subInvoice), "sub_1");
  assert.equal(evalExpr(expr, oneOff), null);
});

test("replay reports per-run success and error without throwing", () => {
  const naive: Mapping = {
    amount: { path: "invoice.total" },
    subscriptionId: { path: "invoice.parent.subscription_details.subscription" },
  };
  const results = replay(naive, [
    { runId: "r1", input: subInvoice },
    { runId: "r2", input: oneOff },
  ]);
  assert.deepEqual(results[0], { runId: "r1", status: "success", output: { amount: 4900, subscriptionId: "sub_1" }, error: null });
  assert.equal(results[1].status, "error");
  assert.match(results[1].error ?? "", /reading 'subscription_details'/);
});

test("a missing field is written as null", () => {
  const [r] = replay({ subscriptionId: { path: "invoice.subscription" } }, [{ runId: "r1", input: subInvoice }]);
  assert.deepEqual(r.output, { subscriptionId: null });
});
