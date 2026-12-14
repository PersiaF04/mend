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
  assert.equal(parked.pending?.proof.verdict, "green");
  assert.deepEqual(calls, ["impacts", "investigate", "similar", "fix", "prove"]);

  const done = await agent.resume("t-approve", { decision: "approved", by: "persia", channel: "app" });
  assert.equal(done.status, "applied");
  assert.deepEqual(calls.slice(5), ["decide", "remember"]);
  assert.equal(done.state.decision?.by, "persia");
});

test("a rejection ends the incident without applying", async () => {
  const { ports, calls } = recording();
  const agent = createAgent(ports, new MemorySaver());
  await agent.startIncident("chg-stripe-basil", "t-reject");
  const done = await agent.resume("t-reject", { decision: "rejected", by: "persia", channel: "slack", note: "not today" });
  assert.equal(done.status, "rejected");
  assert.deepEqual(calls.slice(5), ["decide"], "the rejection is recorded through the one approval path (#157)");
  assert.equal(done.state.applied?.applied, false);
});

test("resume refuses an incident that is not waiting", async () => {
  const agent = createAgent(stubPorts, new MemorySaver());
  await assert.rejects(agent.resume("t-missing", { decision: "approved", by: "persia", channel: "app" }), /not waiting/);
  assert.equal((await agent.getState("t-missing")).status, "unknown");
});

test("a failed platform apply is reported, not remembered (#380)", async () => {
  const { ports, calls } = recording();
  ports.decide = async (fix) => (calls.push("decide"), { workflowId: fix.workflowId, applied: false, detail: "n8n: 401 unauthorized" });
  const agent = createAgent(ports, new MemorySaver());
  await agent.startIncident("chg-stripe-basil", "t-apply-failed");
  const done = await agent.resume("t-apply-failed", { decision: "approved", by: "persia", channel: "app" });
  assert.equal(done.status, "apply_failed");
  assert.equal(done.state.applied?.detail, "n8n: 401 unauthorized");
  assert.ok(!calls.includes("remember"), "an unapplied fix must not enter memory");
});
