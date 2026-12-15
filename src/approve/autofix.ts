/**
 * The closer (#658): a repeat break is matched in fix memory, the approved fix is re-targeted at this
 * automation, proved on its own past runs and, when the policy allows, applied with no one tapping
 * Approve. Each step is emitted as an `autofix_events` doc, so the web app sees it live.
 */
import type { Failure, Fix, Proof } from "../core/types.ts";
import { gateOf, type AutofixGate, type GateDecision, type GateFacts } from "./autofix-gate.ts";
import { auditLine, matchVerdict, proofVerdict, type AutoFixSettings, type FixHistory } from "./autofix-policy.ts";

export type AutoFixStep = "matched" | "proving" | "auto-applied" | "needs-person" | "undone";

/** One live event: `event: autofix` over /api/events, this doc as `data.doc`. */
export interface AutoFixEvent {
  _id: string;
  workspaceId?: string;
  step: AutoFixStep;
  failureId: string;
  workflowId: string;
  client: string;
  changeId?: string; // the vendor change, so GET /api/incidents/:id finds the gate
  matchedFixId?: string; // the remembered fix that matched
  fixId?: string; // the copy for this automation: `<matchedFixId>@<workflowId>`
  score?: number;
  threshold: number;
  proof?: { proofId: string; passed: number; total: number };
  approvalId?: string;
  reason?: string;
  /** The safety gate (#729), once proved: any false check means no auto-apply. */
  gate?: AutofixGate;
  autoApply?: boolean;
  blockedBy?: (keyof AutofixGate)[];
  /** How the memory query fused, and its measured wall time (#798); absent when not measured. */
  method?: MemoryTiming["method"];
  queryMs?: number;
  message: string;
  at: Date;
}

/** The similar() call that found a candidate (#798): its fusion method and measured wall time in ms. */
export interface MemoryTiming { method: "rankFusion" | "app-rrf" | "text-only"; queryMs?: number }

/** `score`: similarity in [0, 1], Atlas Vector Search's cosine score. `memory`: the query that found it, when measured. */
export interface Candidate { fix: Fix; score: number; memory?: MemoryTiming }

export interface AutoFixDeps {
  settings: AutoFixSettings;
  /** Remembered fixes for this failure, best first. */
  candidates(failure: Failure): Promise<Candidate[]>;
  history(fixId: string): Promise<FixHistory>;
  /** Vendors and the person's approval the safety gate checks (#729). */
  gateFacts(matched: Fix, failure: Failure): Promise<GateFacts>;
  /** Replay this automation's own past runs with the fix. */
  prove(fix: Fix): Promise<Proof>;
  /** Record an approval by "mend" (channel "auto") and push the fix to the platform. */
  apply(fix: Fix, proof: Proof): Promise<{ approvalId: string; ok: boolean; detail?: string }>;
  audit(line: string, at: { approvalId: string; fix: Fix; matchedFixId: string; score: number; proof: Proof; failure: Failure }): Promise<void>;
  /** The Slack note, "Mend fixed X on its own. Undo". Its failure never undoes the fix. */
  notify(text: string, approvalId: string, fix: Fix): Promise<void>;
  emit(event: AutoFixEvent): Promise<void>;
  now?: () => Date;
}

export type AutoFixOutcome =
  | { status: "auto-applied"; approvalId: string; fix: Fix; proof: Proof; score: number; line: string; gate: GateDecision }
  | { status: "needs-person"; reason: string; fix?: Fix; proof?: Proof; score?: number; gate?: GateDecision };

/** The matched fix, for this automation: same patches, new id and workflow, no approval yet. */
export function retarget(fix: Fix, failure: Failure, now: Date): Fix {
  const root = fix._id.split("@")[0]!;
  const { embedding: _e, approvedBy: _b, approvedAt: _a, ...rest } = fix;
  return {
    ...rest,
    _id: `${root}@${failure.workflowId}`,
    workflowId: failure.workflowId,
    failureId: failure._id,
    ...(failure.workspaceId && { workspaceId: failure.workspaceId }),
    ...(failure.changeId && { changeId: failure.changeId }),
    createdAt: now,
  };
}

export async function autoFix(failure: Failure, deps: AutoFixDeps): Promise<AutoFixOutcome> {
  const now = deps.now ?? (() => new Date());
  const { settings } = deps;
  const emit = (step: AutoFixStep, message: string, extra: Partial<AutoFixEvent> = {}) => deps.emit({
    _id: `autofix-${failure._id}-${step}`, ...(failure.workspaceId && { workspaceId: failure.workspaceId }), step,
    failureId: failure._id, workflowId: failure.workflowId, client: failure.client, ...(failure.changeId && { changeId: failure.changeId }), threshold: settings.threshold, message, at: now(), ...extra,
  });
  if (!settings.enabled) return { status: "needs-person", reason: "auto-fix is off for this workspace" };
  const candidates = await deps.candidates(failure);
  let chosen: (Candidate & { history: FixHistory }) | undefined;
  let reason = "no past fix matches this break";
  for (const c of candidates) {
    const history = await deps.history(c.fix._id);
    const v = matchVerdict(settings, c.score, history);
    if (v.auto) { chosen = { ...c, history }; break; }
    if (c === candidates[0]) reason = v.reason;
  }
  const top = candidates[0];
  if (!chosen) {
    await emit("needs-person", `A person decides: ${reason}.`, { reason, ...(top && { matchedFixId: top.fix._id, score: top.score }) });
    return { status: "needs-person", reason, ...(top && { score: top.score }) };
  }
  const { score } = chosen, matched = { matchedFixId: chosen.fix._id, score, ...chosen.memory };
  await emit("matched", `Seen this before: matches fix #${chosen.fix._id} (score ${score.toFixed(2)}).`, matched);
  const fix = retarget(chosen.fix, failure, now());
  await emit("proving", `Proving the fix on ${failure.client}'s past runs.`, { ...matched, fixId: fix._id });
  const proof = await deps.prove(fix);
  const proved = { proofId: proof._id, passed: proof.passed, total: proof.runs.length };
  const gate = gateOf({ failure, matched: chosen.fix, applied: fix, proof, history: chosen.history, facts: await deps.gateFacts(chosen.fix, failure) });
  const gated = { gate: gate.gate, autoApply: gate.autoApply, blockedBy: gate.blockedBy };
  const pv = proofVerdict(proof);
  if (!pv.auto || !gate.autoApply) {
    const why = pv.auto ? `the safety gate is closed (${gate.blockedBy.join(", ")})` : pv.reason;
    await emit("needs-person", `A person decides: ${why}.`, { ...matched, fixId: fix._id, proof: proved, reason: why, ...gated, autoApply: false });
    return { status: "needs-person", reason: why, fix, proof, score, gate };
  }

  const applied = await deps.apply(fix, proof);
  if (!applied.ok) {
    const why = `the platform refused the fix${applied.detail ? ` (${applied.detail})` : ""}`;
    await emit("needs-person", `A person decides: ${why}.`, { ...matched, fixId: fix._id, proof: proved, approvalId: applied.approvalId, reason: why, ...gated, autoApply: false });
    return { status: "needs-person", reason: why, fix, proof, score, gate: { ...gate, autoApply: false } };
  }
  const line = auditLine(chosen.fix._id, score, proof);
  await deps.audit(line, { approvalId: applied.approvalId, fix, matchedFixId: chosen.fix._id, score, proof, failure });
  await emit("auto-applied", "Seen this before. Fixed, here's the proof.", { ...matched, fixId: fix._id, proof: proved, approvalId: applied.approvalId, reason: line, ...gated });
  await deps.notify(`Mend fixed ${failure.client} · ${failure.node} on its own. ${line}.`, applied.approvalId, fix).catch(() => {});
  return { status: "auto-applied", approvalId: applied.approvalId, fix, proof, score, line, gate };
}
