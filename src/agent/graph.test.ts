import { test } from "node:test";
import assert from "node:assert/strict";
import { Command, MemorySaver } from "@langchain/langgraph";
import { buildGraph, type ApprovalRequest } from "./graph.ts";
import { stubPorts } from "./ports.ts";

const cfg = (thread_id: string) => ({ configurable: { thread_id } });

test("stops at approve with the patch and proof, before applying", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g1"));
  const snap = await graph.getState(cfg("g1"));
  assert.deepEqual(snap.next, ["approve"]);
  const request = snap.tasks[0]?.interrupts[0]?.value as ApprovalRequest;
  assert.equal(request.changeId, "chg-stripe-basil");
  assert.equal(request.patch.reads, "invoice.parent.subscription_details.subscription");
  assert.equal(snap.values.applied, undefined);
});

test("approve resumes through apply and remember", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g2"));
  const done = await graph.invoke(new Command({ resume: { approved: true, by: "persia" } }), cfg("g2"));
  assert.deepEqual(done.applied, { workflowId: "wf-acme-n8n-send-invoice", applied: true });
  assert.equal(done.remembered, true);
});

test("reject ends without applying", async () => {
  const graph = buildGraph(stubPorts, new MemorySaver());
  await graph.invoke({ changeId: "chg-stripe-basil" }, cfg("g3"));
  const done = await graph.invoke(new Command({ resume: { approved: false } }), cfg("g3"));
  assert.equal(done.applied, undefined);
  assert.deepEqual((await graph.getState(cfg("g3"))).next, []);
});
