/**
 * The agent's view of the other lanes. Each node calls one port; the real
 * implementations live in their own lanes (impact, investigate, memory, proof,
 * approve) and are wired in by whoever builds the agent. Until they land,
 * `stubPorts` returns the Stripe Basil demo answers so the graph runs end to end.
 *
 * Values are kept as plain JSON: the checkpointer stores them in Atlas while
 * the agent waits for a person. Typed loosely on purpose; once the contract in
 * src/core/types.ts lands these narrow to its Impact, Investigation, Fix, Proof.
 */
export type Json = Record<string, unknown>;

/** A person's answer at the approval step, from Slack or the in-app button. */
export interface Decision {
  approved: boolean;
  by?: string;
  note?: string;
}

export interface AgentPorts {
  /** Every (workflow, node, field) the vendor change touches. */
  impacts(changeId: string): Promise<Json[]>;
  /** Why it breaks and what replaced the field, with a source URL. */
  investigate(changeId: string, impacts: Json[]): Promise<Json>;
  /** Past breaks like this one, from fix memory (memory lane `similar`). */
  similar(investigation: Json): Promise<Json[]>;
  /** The patched workflow, reusing a remembered fix when one matches. */
  fix(investigation: Json, matches: Json[]): Promise<Json>;
  /** Replay recorded runs: old version red, patched version green. */
  prove(fix: Json): Promise<Json>;
  /** Push the approved patch to the platforms. */
  apply(fix: Json, decision: Decision): Promise<Json>;
  /** Write the approved fix back to memory (memory lane `rememberFix`). */
  remember(fix: Json, proof: Json): Promise<void>;
}

const BASIL_TO = "invoice.parent.subscription_details.subscription";

/** Canned answers for the Stripe Basil break, so the graph runs with no other lane. */
export const stubPorts: AgentPorts = {
  async impacts(changeId) {
    return [{ changeId, workflowId: "wf-acme-n8n-send-invoice", node: "Stripe Trigger", fieldPath: "invoice.subscription" }];
  },
  async investigate(changeId) {
    return {
      changeId,
      from: "invoice.subscription",
      to: BASIL_TO,
      sourceUrl: "https://docs.stripe.com/changelog/basil",
    };
  },
  async similar() {
    return [];
  },
  async fix(investigation) {
    return { changeId: investigation.changeId, workflowId: "wf-acme-n8n-send-invoice", reads: BASIL_TO, guard: "invoice.parent.type" };
  },
  async prove(fix) {
    return { workflowId: fix.workflowId, before: { passed: 0, failed: 5 }, after: { passed: 5, failed: 0 } };
  },
  async apply(fix) {
    return { workflowId: fix.workflowId, applied: true };
  },
  async remember() {},
};
