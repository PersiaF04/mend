import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { createAgent } from "./agent.ts";
import { stubPorts, type AgentPorts } from "./ports.ts";

function recording() {
  const calls: string[] = [];
  const ports = Object.fromEntries(
    Object.entries(stubPorts).map(([name, fn]) => [name, async (...args: never[]) => {
      calls.push(name);
      return (fn as (...a: never[]) => unknown)(...args);
    }]),
  ) as unknown as AgentPorts;
  return { ports, calls };
}

test("parks at approval with the fix and proof, then applies and remembers on approve", async () => {
  const { ports, calls } = recording();
  const agent = createAgent(ports, new MemorySaver());

  const parked = await agent.startIncident("chg-stripe-basil", "t-approve");
  assert.equal(parked.status, "waiting_for_approval");
  assert.equal(parked.pending?.changeId, "chg-stripe-basil");
  assert.deepEqual(parked.pending?.proof.after, { passed: 5, failed: 0 });
  assert.deepEqual(calls, ["impacts", "investigate", "similar", "fix", "prove"]);

  const done = await agent.resume("t-approve", { approved: true, by: "persia" });
  assert.equal(done.status, "applied");
  assert.deepEqual(calls.slice(5), ["apply", "remember"]);
  assert.equal(done.state.decision?.by, "persia");
});

test("a rejection ends the incident without applying", async () => {
  const { ports, calls } = recording();
  const agent = createAgent(ports, new MemorySaver());
  await agent.startIncident("chg-stripe-basil", "t-reject");
  const done = await agent.resume("t-reject", { approved: false, note: "not today" });
  assert.equal(done.status, "rejected");
  assert.ok(!calls.includes("apply"));
});

test("resume refuses an incident that is not waiting", async () => {
  const agent = createAgent(stubPorts, new MemorySaver());
  await assert.rejects(agent.resume("t-missing", { approved: true }), /not waiting/);
  assert.equal((await agent.getState("t-missing")).status, "unknown");
});
