/**
 * Regression for #547, found by property testing (#539): a decide that throws
 * (an Atlas blip, an applier that throws) must leave the incident decidable,
 * and the fix must still be recorded at most once.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { MemorySaver } from "@langchain/langgraph";
import { createAgent } from "./agent.ts";
import { AlreadyDecided } from "./claims.ts";
import { stubPorts, type AgentPorts, type Decision } from "./ports.ts";

const decision: fc.Arbitrary<Decision> = fc.record({
  decision: fc.constantFrom<Decision["decision"]>("approved", "rejected"),
  by: fc.constantFrom("persia", "sam", "slack:U1"),
  channel: fc.constantFrom<Decision["channel"]>("slack", "app", "phone"),
});

function counting() {
  const decided: Decision[] = [];
  const ports: AgentPorts = {
    ...stubPorts,
    async decide(fix, proof, d) {
      decided.push(d);
      return stubPorts.decide(fix, proof, d);
    },
  };
  return { ports, decided };
}

test("#547: after a failed decide the incident still waits, and a retry applies", async () => {
  let blips = 1;
  const agent = createAgent({ ...stubPorts, decide: async (f, p, d) => { if (blips-- > 0) throw new Error("Atlas blip"); return stubPorts.decide(f, p, d); } }, new MemorySaver());
  await agent.startIncident("chg-stripe-basil", "t-blip");
  const approve: Decision = { decision: "approved", by: "persia", channel: "slack" };
  await assert.rejects(agent.resume("t-blip", approve), /Atlas blip/);
  const stuck = await agent.getState("t-blip");
  assert.equal(stuck.status, "waiting_for_approval");
  assert.equal(stuck.pending?.changeId, "chg-stripe-basil", "the approve card can still be shown");
  assert.equal((await agent.resume("t-blip", approve)).status, "applied");
});

test("property: a failed decide frees the incident for a retry, and still applies at most once", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(decision, { minLength: 1, maxLength: 5 }), fc.nat(2), async (seq, failures) => {
      const { ports, decided } = counting();
      let left = failures;
      const flaky: AgentPorts = {
        ...ports,
        async decide(fix, proof, d) {
          if (left-- > 0) throw new Error("Atlas blip");
          return ports.decide(fix, proof, d);
        },
      };
      const agent = createAgent(flaky, new MemorySaver());
      await agent.startIncident("chg-stripe-basil", "t-flaky");
      const outcomes: string[] = [];
      for (const d of seq)
        outcomes.push(await agent.resume("t-flaky", d).then((v) => v.status, (e: Error) => (e instanceof AlreadyDecided ? "taken" : e.message)));
      const firstWin = outcomes.findIndex((o) => o === "applied" || o === "rejected");
      assert.ok(decided.length <= 1, "decide succeeded at most once");
      if (seq.length > failures) {
        assert.equal(firstWin, failures, `the first try after the blips wins: ${outcomes}`);
        assert.equal(outcomes[firstWin], seq[failures]!.decision === "approved" ? "applied" : "rejected");
        assert.ok(outcomes.slice(firstWin + 1).every((o) => o === "taken"), `${outcomes}`);
      } else assert.equal((await agent.getState("t-flaky")).status, "waiting_for_approval", "still waiting after only blips");
    }),
    { numRuns: 60 },
  );
});
