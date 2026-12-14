import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { ImpactSchema, InvestigationSchema } from "../core/types.ts";
import { createAgent } from "./agent.ts";
import { demoPorts } from "./demo-ports.ts";

test("impacts come from the impact lane: every Basil-affected workflow, high severity first", async () => {
  const impacts = await demoPorts.impacts("chg-stripe-basil");
  assert.equal(new Set(impacts.map((i) => i.workflowId)).size, 7);
  assert.equal(impacts[0]!.severity, "high");
  impacts.forEach((i) => ImpactSchema.parse(i));
});

test("the investigation is the recorded AutoCua run, with its source", async () => {
  const inv = InvestigationSchema.parse(await demoPorts.investigate("chg-stripe-basil", []));
  assert.equal(inv.replacementFieldPath, "invoice.parent.subscription_details.subscription");
  assert.match(inv.sourceUrl, /docs\.stripe\.com\/changelog/);
  assert.equal(inv.via, "recorded");
});

test("an unknown change fails the incident instead of guessing", async () => {
  await assert.rejects(demoPorts.impacts("chg-nope"), /unknown vendor change/);
});

test("the agent parks the Basil incident with demo ports", async () => {
  const agent = createAgent(demoPorts, new MemorySaver());
  const view = await agent.startIncident("chg-stripe-basil", "t-demo");
  assert.equal(view.status, "waiting_for_approval");
  assert.equal(view.state.impacts?.length, (await demoPorts.impacts("chg-stripe-basil")).length);
});
