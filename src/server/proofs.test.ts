import { test } from "node:test";
import assert from "node:assert/strict";
import { generateFixtures } from "../core/fixtures-runs.ts";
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

test("lane 0's recorded runs are reshaped to Basil: the one-offs go red under the naive rename", () => {
  const runs = generateFixtures().runs.filter((r) => r.workflowId === WF);
  const oneOffs = runs.filter((r) => !(r.steps[0]?.output as { body: { data: { object: { subscription?: string } } } }).body.data.object.subscription).length;
  const naive = proveFix(proposeFix(WF, "naive"), inputsFrom(runs));
  assert.deepEqual([naive.total, naive.red.length], [runs.length, oneOffs]);
  assert.ok(oneOffs > 0 && naive.red.every((r) => r.oneOff));
  assert.equal(proveFix(proposeFix(WF, "structural"), inputsFrom(runs)).passed, runs.length);
});

test("the demo workflow's recorded runs hold exactly 9 one-offs, so the naive rename is 41/50 on stage", () => {
  const runs = generateFixtures().runs.filter((r) => r.workflowId === WF);
  const naive = proveFix(proposeFix(WF, "naive"), inputsFrom(runs));
  assert.deepEqual([naive.total, naive.passed, naive.red.length], [50, 41, 9]);
});

test("an approved fix reads closer to the second break than the seeded past fixes, so the flywheel matches it first", async () => {
  const { FakeVoyage } = await import("../adapters/fakes.ts");
  const { failureQuery } = await import("../memory/similar.ts");
  const { secondFailure } = await import("./second.ts");
  const v = new FakeVoyage();
  const q = v.vector(failureQuery(secondFailure()));
  const cos = (text: string) => v.vector(text).reduce((s, x, i) => s + x * q[i]!, 0);
  const fix = proposeFix(WF, "structural");
  assert.match(fix.searchText, /2025-03-31\.basil invoice\.subscription is undefined/);
  for (const past of generateFixtures().fixes) assert.ok(cos(fix.searchText) > cos(past.searchText), past._id);
});

test("a proposed fix and its proof carry the workspace they were made in (#291)", () => {
  const fix = proposeFix(WF, "structural", new Date(), "ws-a");
  assert.equal(fix.workspaceId, "ws-a");
  assert.equal(proveFix(fix, inputsFrom([])).workspaceId, "ws-a");
  assert.equal("workspaceId" in proposeFix(WF, "structural"), false);
});
