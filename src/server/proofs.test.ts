import { test } from "node:test";
import assert from "node:assert/strict";
import { inputsFrom, proposeFix, proveFix } from "./proofs.ts";

const WF = "wf-acme-n8n-send-invoice";

test("naive rename: 41/50 pass, the 9 one-off invoices go red", () => {
  const proof = proveFix(proposeFix(WF, "naive"), inputsFrom([]));
  assert.deepEqual([proof.total, proof.passed, proof.red.length, proof.verdict], [50, 41, 9, "red"]);
  assert.ok(proof.red.every((r) => r.oneOff));
});

test("structural fix: 50/50 pass, green", () => {
  const fix = proposeFix(WF, "structural");
  const proof = proveFix(fix, inputsFrom([]));
  assert.deepEqual([proof.total, proof.passed, proof.verdict, proof.fixId], [50, 50, "green", fix._id]);
  assert.match(fix.patches[0]!.after, /parent\?\.type === 'subscription_details'/);
});
