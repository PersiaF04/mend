/**
 * Property tests for the approval state machine (#156, #157, #539): whatever
 * sequence of decisions arrives, sequentially or all at once, from Slack, the
 * app and the phone, a parked incident is decided once. The fix is pushed at
 * most once, only on approval, and a rejection is terminal.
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
/** Decisions in waves: every decision in a wave races the others. */
const waves = fc.array(fc.array(decision, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 4 });

function counting() {
  const decided: Decision[] = [];
  let remembered = 0;
  const ports: AgentPorts = {
    ...stubPorts,
    async decide(fix, proof, d) {
      decided.push(d);
      return stubPorts.decide(fix, proof, d);
    },
    async remember() { remembered++; },
  };
  return { ports, decided, remembered: () => remembered };
}

test("property: an incident is decided once, applied at most once, and a rejection is terminal", async () => {
  await fc.assert(
    fc.asyncProperty(waves, async (ws) => {
      const { ports, decided, remembered } = counting();
      const agent = createAgent(ports, new MemorySaver());
      await agent.startIncident("chg-stripe-basil", "t-prop");
      let wins = 0;
      for (const wave of ws) {
        const results = await Promise.allSettled(wave.map((d) => agent.resume("t-prop", d)));
        for (const r of results) {
          if (r.status === "fulfilled") wins++;
          else assert.ok(r.reason instanceof AlreadyDecided, `unexpected ${String(r.reason)}`);
        }
      }
      assert.equal(wins, 1, "exactly one decision wins");
      assert.equal(decided.length, 1, "the approval path runs once");
      const won = decided[0]!;
      const final = await agent.getState("t-prop");
      assert.equal(final.status, won.decision === "approved" ? "applied" : "rejected");
      assert.equal(remembered(), won.decision === "approved" ? 1 : 0, "only an approved fix is remembered");
      assert.equal(final.state.decision?.by, won.by);
    }),
    { numRuns: 60 },
  );
});
