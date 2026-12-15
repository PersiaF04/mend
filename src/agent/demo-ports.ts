/**
 * Ports wired to the lanes that have landed, over lane 0's demo world
 * (src/core/fixtures*.ts): impacts from the impact matcher, the investigation
 * from the recorded AutoCua run, the fix from the fix lane's generateFix
 * (Claude when ANTHROPIC_API_KEY is set, else the rule patcher), and the proof
 * from the proof lane's side-effect-free replay over the workflow's recorded
 * runs, reshaped to the post-change (Basil) API. Memory and apply stay stubbed.
 */
import { BASIL, generateFixtures } from "../core/fixtures-runs.ts";
import type { Run, VendorChange } from "../core/types.ts";
import { generateFix } from "../fix/generate.ts";
import { BASIL as IMPACT_BASIL } from "../impact/fixture.ts";
import { matchImpacts } from "../impact/match.ts";
import { STRIPE_BASIL_TASK, loadStripeBasilFixture } from "../investigate/autocua.ts";
import { prove } from "../proof/prove.ts";
import { stubPorts, type AgentPorts } from "./ports.ts";

// The impact lane's own fixture id is accepted too, for callers seeded from it.
const CHANGES: Record<string, VendorChange> = { [BASIL._id]: BASIL, [IMPACT_BASIL._id]: BASIL };
/** True for the recorded Basil changes these ports answer; anything else is live (src/agent/live-ports.ts). */
export const isDemoChange = (changeId: string) => changeId in CHANGES;
let world: ReturnType<typeof generateFixtures> | undefined;
const demo = () => (world ??= generateFixtures());

function change(changeId: string): VendorChange {
  const found = CHANGES[changeId];
  if (!found) throw new Error(`unknown vendor change ${changeId}`);
  return found;
}

/** A recorded pre-Basil run as Basil would send it: invoice.subscription moved under invoice.parent. */
export function toBasil<T>(value: T): T {
  if (Array.isArray(value)) return value.map(toBasil) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toBasil(v)])) as Record<string, unknown>;
  if (out.object === "invoice" && "subscription" in out) {
    const { subscription, ...rest } = out;
    return { ...rest, parent: subscription ? { type: "subscription_details", subscription_details: { subscription } } : null } as T;
  }
  return out as T;
}

export const demoPorts: AgentPorts = {
  ...stubPorts,
  async impacts(changeId) {
    return matchImpacts(change(changeId), demo().workflows);
  },
  async investigate(changeId) {
    const found = loadStripeBasilFixture();
    return {
      _id: `inv-${changeId}`, question: STRIPE_BASIL_TASK, answer: found.answer,
      replacementFieldPath: change(changeId).replacements[0]?.to, sourceUrl: found.sourceUrl, via: "recorded", foundAt: new Date(),
    };
  },
  async fix(_investigation, matches, impacts) {
    // The n8n demo workflow: Make/Zapier exports carry a definition too (#418), but the patcher writes n8n expressions.
    const hit = impacts.find((i) => demo().workflows.some((w) => w._id === i.workflowId && w.platform === "n8n" && w.definition));
    if (!hit) throw new Error("no affected workflow has a definition to patch");
    const workflow = demo().workflows.find((w) => w._id === hit.workflowId)!;
    return generateFix({ workflow, change: change(hit.changeId), kind: "structural", priorFixes: matches });
  },
  async prove(fix) {
    const workflow = demo().workflows.find((w) => w._id === fix.workflowId);
    if (!workflow) throw new Error(`unknown workflow ${fix.workflowId}`);
    const runs: Run[] = demo().runs.filter((r) => r.workflowId === fix.workflowId).map(toBasil);
    return prove({ fix, original: workflow.definition, change: change(fix.changeId ?? BASIL._id), runs });
  },
};
