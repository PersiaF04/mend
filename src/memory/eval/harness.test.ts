import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../../adapters/fakes.ts";
import { EVAL_CASES, EVAL_FIXES } from "./cases.ts";
import { analyse, rankAll, ranked, recall, tune } from "./harness.ts";

const rankings = await rankAll(EVAL_CASES, EVAL_FIXES, new FakeVoyage());

test("analyse keeps dotted and snake_case identifiers whole, like Lucene's standard tokenizer", () => {
  assert.deepEqual(analyse("Cannot read invoice.subscription (customer_id)."), ["cannot", "read", "invoice.subscription", "customer_id"]);
});

test("recall@k counts a hit only when the labelled fix is in the top k", () => {
  const [a, b] = EVAL_CASES;
  const doc = (id: string) => EVAL_FIXES.find((f) => f._id === `fix-${id}`)!;
  const rs = [{ text: [doc(a!.id)], vector: [] }, { text: [doc(a!.id), doc("slack-channels-list"), doc(b!.id)], vector: [] }];
  assert.deepEqual(recall([a!, b!], rs, "text"), { at1: 0.5, at3: 1 });
  assert.deepEqual(recall([a!, b!], rs, "vector"), { at1: 0, at3: 0 });
});

test("both Stripe Basil failures match their own fix first, never the naive rename", () => {
  for (const id of ["stripe-invoice-subscription", "stripe-period-end"]) {
    const i = EVAL_CASES.findIndex((c) => c.id === id);
    assert.equal(ranked(rankings[i]!, "fused", { lexical: 1, semantic: 1 })[0]?._id, `fix-${id}`);
  }
});

test("fused recall stays at or above the measured baseline (regression floor)", () => {
  const fused = recall(EVAL_CASES, rankings, "fused");
  assert.ok(fused.at1 >= 0.9, `recall@1 ${fused.at1}`);
  assert.ok(fused.at3 >= 0.95, `recall@3 ${fused.at3}`);
});

test("tune picks the best recall@1 and prefers the weight closest to 1:1 on a tie", () => {
  const { rows, best } = tune(EVAL_CASES, rankings, [0.5, 1, 2]);
  assert.equal(rows.length, 3);
  assert.equal(best.at1, Math.max(...rows.map((r) => r.at1)));
  const tied = rows.filter((r) => r.at1 === best.at1 && r.at3 === best.at3).map((r) => r.weights.lexical);
  if (tied.includes(1)) assert.equal(best.weights.lexical, 1);
});
