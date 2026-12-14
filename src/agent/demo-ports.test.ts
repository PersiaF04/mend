import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { FixSchema, ImpactSchema, InvestigationSchema } from "../core/types.ts";
import { createAgent } from "./agent.ts";
import { demoPorts, toBasil } from "./demo-ports.ts";

const CHG = "change-stripe-basil";

test("impacts come from the impact lane over lane 0's world", async () => {
  const impacts = await demoPorts.impacts(CHG);
  assert.ok(impacts.some((i) => i.workflowId === "wf-acme-n8n-send-invoice"));
  assert.ok(new Set(impacts.map((i) => i.workflowId)).size >= 7);
  impacts.forEach((i) => ImpactSchema.parse(i));
});

test("the investigation is the recorded AutoCua run, with its source", async () => {
  const inv = InvestigationSchema.parse(await demoPorts.investigate(CHG, []));
  assert.equal(inv.replacementFieldPath, "invoice.parent.subscription_details.subscription");
  assert.match(inv.sourceUrl, /docs\.stripe\.com\/changelog/);
});

test("an unknown change fails the incident instead of guessing", async () => {
  await assert.rejects(demoPorts.impacts("chg-nope"), /unknown vendor change/);
});

test("toBasil moves invoice.subscription under parent, null for one-offs", () => {
  const run = { body: { data: { object: { object: "invoice", id: "in_1", subscription: "sub_1" } } }, other: [{ object: "invoice", subscription: null }] };
  assert.deepEqual(toBasil(run), {
    body: { data: { object: { object: "invoice", id: "in_1", parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } } } },
    other: [{ object: "invoice", parent: null }],
  });
});

test("the structural fix proves green on the demo workflow's recorded runs", async () => {
  const impacts = await demoPorts.impacts(CHG);
  const fix = FixSchema.parse(await demoPorts.fix(await demoPorts.investigate(CHG, impacts), [], impacts));
  assert.equal(fix.workflowId, "wf-acme-n8n-send-invoice");
  assert.match(fix.patches[0]!.after, /parent\?\.type === 'subscription_details'/);
  const proof = await demoPorts.prove(fix);
  assert.equal(proof.verdict, "green");
  assert.equal(proof.passed, 50);
});

test("the agent parks the Basil incident with demo ports", async () => {
  const view = await createAgent(demoPorts, new MemorySaver()).startIncident(CHG, "t-demo");
  assert.equal(view.status, "waiting_for_approval");
  assert.equal(view.pending?.proof.verdict, "green");
});
