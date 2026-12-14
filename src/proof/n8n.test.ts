import { test } from "node:test";
import assert from "node:assert/strict";
import { evalN8n } from "./n8n.ts";
import { replay } from "./replay.ts";

const sub = { total: 4900, parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } };
const oneOff = { total: 1200, parent: null };
const structural = "={{ $json.parent?.type === 'subscription_details' ? $json.parent.subscription_details.subscription : null }}";

test("a whole expression returns the raw value", () => {
  assert.equal(evalN8n("={{ $json.total }}", sub), 4900);
  assert.equal(evalN8n("={{ $json.subscription }}", sub), undefined);
  assert.equal(evalN8n(structural, sub), "sub_1");
  assert.equal(evalN8n(structural, oneOff), null);
});

test("text with expressions is interpolated; plain text passes through", () => {
  assert.equal(evalN8n("=Invoice total {{ $json.total }} pence", sub), "Invoice total 4900 pence");
  assert.equal(evalN8n("Paid", sub), "Paid");
});

test("the naive rename throws n8n's error on a one-off invoice", () => {
  assert.throws(() => evalN8n("={{ $json.parent.subscription_details.subscription }}", oneOff), /Cannot read properties of null/);
});

test("the sandbox has no process or require", () => {
  assert.throws(() => evalN8n("={{ process.exit(1) }}", sub), /process is not defined/);
  assert.throws(() => evalN8n("={{ require('fs') }}", sub), /require is not defined/);
});

test("replay accepts n8n expressions as mappings", () => {
  const [r1, r2] = replay({ subscriptionId: structural, amount: "={{ $json.total }}" }, [
    { runId: "r1", input: sub },
    { runId: "r2", input: oneOff },
  ]);
  assert.deepEqual(r1.output, { subscriptionId: "sub_1", amount: 4900 });
  assert.deepEqual(r2.output, { subscriptionId: null, amount: 1200 });
});
