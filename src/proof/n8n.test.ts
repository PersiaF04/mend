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

test("#203: the vm escape payload cannot reach process", () => {
  assert.throws(() => evalN8n('={{ $json.constructor.constructor("return process.env.HOME")() }}', {}), /not allowed/);
  assert.throws(() => evalN8n('={{ $json["constructor"]["constructor"]("return process")() }}', {}), /not allowed/);
});

test("#203: prototype tricks are rejected or read as undefined", () => {
  const payloads = ["$json.__proto__", "$json['__proto__']", "$json['__pro' + 'to__']", "$json.prototype",
    "$json.toString.constructor", "(1).constructor", "'a'['constructor']", "$json?.constructor", "String.constructor",
    "[].constructor", "this.process", "globalThis.process", "Function('return 1')()", "$json.valueOf()",
    "$json.hasOwnProperty('a')", "'x'.constructor('y')", "eval('1')", "$json.a.toString.call(1)", "import('fs')",
    "`${process}`", "x => x", "$json.a = 1", "$json.a.slice.apply(1)", "$json.toString()"];
  for (const p of payloads) {
    let out: unknown;
    try { out = evalN8n(`={{ ${p} }}`, { a: "s" }); } catch { continue; }
    assert.equal(out, undefined, `${p} returned ${String(out)}`);
  }
});

test("#203: oversized and deeply nested expressions stop", () => {
  assert.throws(() => evalN8n(`={{ ${"(".repeat(200)}1${")".repeat(200)} }}`, {}), /nests too deeply/);
  assert.throws(() => evalN8n(`={{ ${"1+".repeat(3000)}1 }}`, {}), /too long/);
  assert.throws(() => evalN8n(`={{ ${"1+".repeat(1500)}1 }}`, {}), /step limit/);
});

test("#203: the supported subset still evaluates", () => {
  const item = { headers: { "user-agent": "n8n" }, lines: { data: [{ price: { id: "p1" } }] }, name: " Ada " };
  assert.equal(evalN8n("={{ $json.headers['user-agent'] }}", item), "n8n");
  assert.equal(evalN8n("={{ $json.lines.data[0].price.id }}", item), "p1");
  assert.equal(evalN8n("={{ $json.missing?.deep.path ?? 'none' }}", item), "none");
  assert.equal(evalN8n("={{ $json.name.trim().toUpperCase() }}", item), "ADA");
  assert.equal(evalN8n("={{ !$json.missing && 4900 / 100 === 49 }}", item), true);
});
