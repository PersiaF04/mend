import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { createAgent } from "../agent/agent.ts";
import { stubPorts } from "../agent/ports.ts";
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import { matchImpacts } from "../impact/match.ts";
import { createOrchestrator, stagePorts, UnknownIncident } from "./orchestrator.ts";

test("change → impacts → match and proof written → parked → approved and applied", async () => {
  const written: Array<[string, string]> = [];
  const ports = stagePorts(stubPorts, { write: async (c, doc) => void written.push([c, doc._id]) });
  const orch = createOrchestrator({ analyze: async (c) => matchImpacts(c, WORKFLOWS), agent: createAgent(ports, new MemorySaver()) });

  const { impacts, incident } = await orch.onChange(BASIL);
  assert.equal(new Set(impacts.map((i) => i.workflowId)).size, 7);
  assert.equal(incident?.status, "waiting_for_approval");
  assert.deepEqual(written.map(([c]) => c), ["matches", "proofs"]);
  assert.match(written[0]?.[1] ?? "", /^match-inv-/);

  assert.equal((await orch.incident(BASIL._id)).status, "waiting_for_approval");
  const done = await orch.decide(BASIL._id, { decision: "approved", by: "persia", channel: "app" });
  assert.equal(done.status, "applied");
});

test("no impacts, no incident; unknown incidents are reported", async () => {
  let started = 0;
  const agent = { startIncident: async () => (started++, { threadId: "t", status: "running" }), resume: async () => ({ threadId: "t", status: "x" }), getState: async () => ({ threadId: "t", status: "x" }) };
  const orch = createOrchestrator({ analyze: async () => [], agent });
  assert.equal((await orch.onChange(BASIL)).incident, undefined);
  assert.equal(started, 0);
  await assert.rejects(orch.incident("nope"), UnknownIncident);
});
