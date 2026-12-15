/**
 * The auto-fix safety gate as data (#729): every value comes from a real check, and any
 * one failing means Mend does not auto-apply; the incident goes to "Needs approval".
 * Sent on every gated `autofix` SSE frame and on GET /api/incidents/:id.
 */
import type { Failure, Fix, Proof } from "../core/types.ts";
import type { FixHistory } from "./autofix-policy.ts";

export interface AutofixGate {
  sameVendor: boolean; // the matched fix's vendor is this break's vendor
  sameFieldSignature: boolean; // this break's field path is one the matched fix rewrites
  priorFixApprovedBy: string | null; // the person who approved the matched fix; null = never a person → closed
  priorFixApprovedAt: string | null; // ISO 8601; null → closed
  proofOnThisWorkflow: string; // "passed/total" on THIS workflow's recorded runs; open only when all passed
  undoReady: boolean; // the reverse patch exists and the matched fix was never undone
}

export interface GateDecision {
  gate: AutofixGate;
  autoApply: boolean; // every check passes
  blockedBy: (keyof AutofixGate)[]; // the checks that failed
}

/** What the gate reads beyond the fix and the proof (Atlas in production). */
export interface GateFacts {
  /** Each side's vendor: the doc's own `vendor`, else its vendor change's. */
  fixVendor?: string;
  failureVendor?: string;
  /** The latest approval of the matched fix by a person, never Mend's own `auto` one. */
  personApproval: { by: string; at: Date } | null;
}

/** The field paths in a fix's shape-only searchText, e.g. `invoice.subscription`. */
const fieldPaths = (searchText: string) => new Set(searchText.split(/[\s,;()"'`]+/).filter((t) => /^[\w$-]+(\.[\w$[\]-]+)+$/.test(t)));

export function gateOf(i: { failure: Failure; matched: Fix; applied: Fix; proof: Proof; history: FixHistory; facts: GateFacts }): GateDecision {
  const { failure, matched, applied, proof, history, facts } = i;
  const total = proof.runs.length;
  const proofOpen = total > 0 && proof.passed === total && proof.failed === 0 && proof.verdict === "green" && proof.workflowId === failure.workflowId;
  const gate: AutofixGate = {
    sameVendor: !!facts.fixVendor && facts.fixVendor.toLowerCase() === facts.failureVendor?.toLowerCase(),
    sameFieldSignature: !!failure.fieldPath && fieldPaths(matched.searchText).has(failure.fieldPath),
    priorFixApprovedBy: facts.personApproval?.by ?? null,
    priorFixApprovedAt: facts.personApproval?.at.toISOString() ?? null,
    proofOnThisWorkflow: `${proof.passed}/${total}`,
    undoReady: !history.rolledBack && applied.patches.length > 0 && applied.patches.every((p) => p.before !== p.after),
  };
  const open: Record<keyof AutofixGate, boolean> = {
    sameVendor: gate.sameVendor,
    sameFieldSignature: gate.sameFieldSignature,
    priorFixApprovedBy: gate.priorFixApprovedBy !== null,
    priorFixApprovedAt: gate.priorFixApprovedAt !== null,
    proofOnThisWorkflow: proofOpen,
    undoReady: gate.undoReady,
  };
  const blockedBy = (Object.keys(open) as (keyof AutofixGate)[]).filter((k) => !open[k]);
  return { gate, autoApply: blockedBy.length === 0, blockedBy };
}
