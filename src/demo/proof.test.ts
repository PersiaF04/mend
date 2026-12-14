import { test } from "node:test";
import assert from "node:assert/strict";
import { NAIVE, STRUCTURAL, prove, proveNaive, proveStructural, recordedInvoices } from "./proof.ts";

test("50 recorded invoices, 9 of them one-off sales", () => {
  const runs = recordedInvoices();
  assert.equal(runs.length, 50);
  assert.equal(runs.filter((r) => (r.input as { invoice: { parent: unknown } }).invoice.parent === null).length, 9);
});

test("the naive rename is 41/50; the structural fix is 50/50", async () => {
  assert.deepEqual(prove(NAIVE), { passed: 41, total: 50 });
  assert.deepEqual(prove(STRUCTURAL), { passed: 50, total: 50 });
  const naive = await proveNaive();
  assert.equal(naive.live, true);
  assert.match(naive.line, /41\/50 passed, red on 9/);
  assert.match((await proveStructural()).line, /50\/50 passed, green/);
});
