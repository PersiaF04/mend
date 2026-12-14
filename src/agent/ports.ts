/**
 * The agent's view of the other lanes. Each node calls one port; the real
 * implementations live in their own lanes (impact, investigate, memory, proof,
 * approve). Until they're wired in, `stubPorts` returns the Stripe Basil demo
 * answers as valid src/core/types.ts documents, so the graph runs end to end.
 *
 * Values are checkpointed (MongoDBSaver: Atlas) while the agent waits for a
 * person, and Dates come back from a checkpoint as ISO strings, so the graph
 * re-parses state through the core schemas before handing it to a port.
 */
import type { Approval, Fix, Impact, Investigation, Proof } from "../core/types.ts";

/**
 * A person's answer at the approval step: the same fields the `approvals` doc records,
 * so the agent and src/approve share one model (#157).
 */
export type Decision = Pick<Approval, "decision" | "by" | "channel"> & { note?: string };

/** The HTTP body of POST /api/incidents/{id}/decision (kept as is for clients). */
export interface DecisionRequest {
  approved: boolean;
  by?: string;
  note?: string;
}

export function toDecision(req: DecisionRequest, channel: Approval["channel"] = "app"): Decision {
  return { decision: req.approved ? "approved" : "rejected", by: req.by ?? "in-app", channel, ...(req.note && { note: req.note }) };
}

/** What recording the decision did: the approval's id and, when approved, the apply result. */
export interface Applied {
  workflowId: string;
  applied: boolean;
  approvalId?: string;
  detail?: string;
}

export interface AgentPorts {
  /** Every (workflow, node, field) the vendor change touches. */
  impacts(changeId: string): Promise<Impact[]>;
  /** Why it breaks and what replaced the field, with a source URL. */
  investigate(changeId: string, impacts: Impact[]): Promise<Investigation>;
  /** Past fixes like this one, from fix memory (memory lane `similar`). */
  similar(investigation: Investigation): Promise<Fix[]>;
  /** The patched workflow, reusing a remembered fix when one matches. */
  fix(investigation: Investigation, matches: Fix[], impacts: Impact[]): Promise<Fix>;
  /** Replay recorded runs: old version red, patched version green. */
  prove(fix: Fix): Promise<Proof>;
  /** Record the decision (approved or rejected) and, only when approved, push the patch: src/approve's decide. */
  decide(fix: Fix, proof: Proof, decision: Decision): Promise<Applied>;
  /** Write the approved fix back to memory (memory lane `rememberFix`). */
  remember(fix: Fix, proof: Proof): Promise<void>;
}

const WF = "wf-acme-n8n-send-invoice";
const BASIL_TO = "invoice.parent.subscription_details.subscription";
const at = new Date("2026-12-15T09:00:00Z");

/** Canned answers for the Stripe Basil break, so the graph runs with no other lane. */
export const stubPorts: AgentPorts = {
  async impacts(changeId) {
    return [{ _id: `imp-${changeId}-1`, changeId, workflowId: WF, client: "acme-gym", platform: "n8n", node: "Map invoice to deal", fieldPath: "invoice.subscription", severity: "high", detectedAt: at }];
  },
  async investigate(changeId) {
    return {
      _id: `inv-${changeId}`,
      question: "find what replaced invoice.subscription in Stripe's Basil changelog",
      answer: `invoice.subscription moved to ${BASIL_TO}, set only when invoice.parent.type is subscription_details`,
      replacementFieldPath: BASIL_TO,
      sourceUrl: "https://docs.stripe.com/changelog/basil",
      via: "recorded",
      foundAt: at,
    };
  },
  async similar() {
    return [];
  },
  async fix(investigation) {
    return {
      _id: `fix-${investigation._id}`,
      workflowId: WF,
      kind: "structural",
      summary: "Read the subscription id from invoice.parent, and route one-off invoices to a one-off sale.",
      searchText: `invoice.subscription ${BASIL_TO} stripe basil`,
      patches: [{ node: "Map invoice to deal", before: "{{ $json.body.data.object.subscription }}", after: `{{ $json.body.data.object.parent?.type === 'subscription_details' ? $json.body.data.object.${BASIL_TO.slice(8)} : null }}` }],
      createdAt: at,
    };
  },
  async prove(fix) {
    const runs = [1, 2, 3, 4, 5].map((n) => ({ runId: `run-${n}`, passed: true, checks: [{ name: "subscription id present", passed: true }] }));
    return { _id: `proof-${fix._id}`, fixId: fix._id, workflowId: fix.workflowId, mode: "offline", runs, passed: 5, failed: 0, verdict: "green", createdAt: at };
  },
  async decide(fix, _proof, decision) {
    return { workflowId: fix.workflowId, applied: decision.decision === "approved" };
  },
  async remember() {},
};
