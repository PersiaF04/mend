/**
 * Ports wired to the lanes that have landed, over the demo fixture: impacts
 * from the impact lane's matcher, the investigation from the investigate
 * lane's recorded AutoCua run. The rest stay on `stubPorts` until their lanes
 * land (memory `similar`, fix, proof replay, approve's applier).
 */
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import { matchImpacts } from "../impact/match.ts";
import { STRIPE_BASIL_TASK, loadStripeBasilFixture } from "../investigate/autocua.ts";
import type { VendorChange } from "../core/types.ts";
import { stubPorts, type AgentPorts } from "./ports.ts";

const CHANGES: Record<string, VendorChange> = { [BASIL._id]: BASIL };

function change(changeId: string): VendorChange {
  const found = CHANGES[changeId];
  if (!found) throw new Error(`unknown vendor change ${changeId}`);
  return found;
}

export const demoPorts: AgentPorts = {
  ...stubPorts,
  async impacts(changeId) {
    return matchImpacts(change(changeId), WORKFLOWS);
  },
  async investigate(changeId) {
    const found = loadStripeBasilFixture();
    return {
      _id: `inv-${changeId}`,
      question: STRIPE_BASIL_TASK,
      answer: found.answer,
      replacementFieldPath: change(changeId).replacements[0]?.to,
      sourceUrl: found.sourceUrl,
      via: "recorded",
      foundAt: new Date(),
    };
  },
};
