import { test } from "node:test";
import assert from "node:assert/strict";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph, type ApprovalRequest } from "./graph.ts";
import { stubPorts } from "./ports.ts";
import { FixSchema, ImpactSchema, InvestigationSchema, ProofSchema } from "../core/types.ts";

const cfg = (thread_id: string) => ({ configurable: { thread_id } });

test("stops at approve with the patch and proof, before applying", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g1"));
  const snap = await graph.getState(cfg("g1"));
  assert.deepEqual(snap.next, ["approve"]);
  const request = snap.tasks[0]?.interrupts[0]?.value as ApprovalRequest;
  assert.equal(request.changeId, "chg-stripe-basil");
  assert.match(request.patch.patches[0]!.after, /parent\.subscription_details\.subscription/);
  assert.equal(snap.values.applied, undefined);
});

test("approve resumes through decide and remember", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g2"));
  const done = await graph.invoke(new Command({ resume: { decision: "approved", by: "persia", channel: "app" } }), cfg("g2"));
  assert.deepEqual(done.applied, { workflowId: "wf-acme-n8n-send-invoice", applied: true });
  assert.equal(done.remembered, true);
});

test("reject is recorded but not applied", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g3"));
  const done = await graph.invoke(new Command({ resume: { decision: "rejected", by: "persia", channel: "app" } }), cfg("g3"));
  assert.deepEqual(done.applied, { workflowId: "wf-acme-n8n-send-invoice", applied: false });
  assert.equal(done.remembered, undefined);
  assert.deepEqual((await graph.getState(cfg("g3"))).next, []);
});

test("the stubs are valid core documents", async () => {
  const [impact] = await stubPorts.impacts("chg-stripe-basil");
  const inv = InvestigationSchema.parse(await stubPorts.investigate("chg-stripe-basil", [impact!]));
  const fix = FixSchema.parse(await stubPorts.fix(inv, [], [impact!]));
  ImpactSchema.parse(impact);
  ProofSchema.parse(await stubPorts.prove(fix));
});
