/**
 * The closer (#658): a repeat break is matched in fix memory, the approved fix is re-targeted at this
 * automation, proved on its own past runs and, when the policy allows, applied with no one tapping
 * Approve. Each step is emitted as an `autofix_events` doc, so the web app sees it live.
 */
import type { Failure, Fix, Proof } from "../core/types.ts";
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
  matchedFixId?: string; // the remembered fix that matched
  fixId?: string; // the copy for this automation: `<matchedFixId>@<workflowId>`
  score?: number;
  threshold: number;
  proof?: { proofId: string; passed: number; total: number };
  approvalId?: string;
  reason?: string;
  message: string;
  at: Date;
}

/** `score`: similarity in [0, 1], Atlas Vector Search's cosine score. */
export interface Candidate { fix: Fix; score: number }

export interface AutoFixDeps {
  settings: AutoFixSettings;
  /** Remembered fixes for this failure, best first. */
  candidates(failure: Failure): Promise<Candidate[]>;
  history(fixId: string): Promise<FixHistory>;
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
  | { status: "auto-applied"; approvalId: string; fix: Fix; proof: Proof; score: number; line: string }
  | { status: "needs-person"; reason: string; fix?: Fix; proof?: Proof; score?: number };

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
    failureId: failure._id, workflowId: failure.workflowId, client: failure.client, threshold: settings.threshold, message, at: now(), ...extra,
  });
  if (!settings.enabled) return { status: "needs-person", reason: "auto-fix is off for this workspace" };
  const candidates = await deps.candidates(failure);
  let chosen: Candidate | undefined;
  let reason = "no past fix matches this break";
  for (const c of candidates) {
    const v = matchVerdict(settings, c.score, await deps.history(c.fix._id));
    if (v.auto) { chosen = c; break; }
    if (c === candidates[0]) reason = v.reason;
  }
  const top = candidates[0];
  if (!chosen) {
    await emit("needs-person", `A person decides: ${reason}.`, { reason, ...(top && { matchedFixId: top.fix._id, score: top.score }) });
    return { status: "needs-person", reason, ...(top && { score: top.score }) };
  }
  const { score } = chosen, matched = { matchedFixId: chosen.fix._id, score };
  await emit("matched", `Seen this before: matches fix #${chosen.fix._id} (score ${score.toFixed(2)}).`, matched);
  const fix = retarget(chosen.fix, failure, now());
  await emit("proving", `Proving the fix on ${failure.client}'s past runs.`, { ...matched, fixId: fix._id });
  const proof = await deps.prove(fix);
  const proved = { proofId: proof._id, passed: proof.passed, total: proof.runs.length };
  const pv = proofVerdict(proof);
  if (!pv.auto) {
    await emit("needs-person", `A person decides: ${pv.reason}.`, { ...matched, fixId: fix._id, proof: proved, reason: pv.reason });
    return { status: "needs-person", reason: pv.reason, fix, proof, score };
  }

  const applied = await deps.apply(fix, proof);
  if (!applied.ok) {
    const why = `the platform refused the fix${applied.detail ? ` (${applied.detail})` : ""}`;
    await emit("needs-person", `A person decides: ${why}.`, { ...matched, fixId: fix._id, proof: proved, approvalId: applied.approvalId, reason: why });
    return { status: "needs-person", reason: why, fix, proof, score };
  }
  const line = auditLine(chosen.fix._id, score, proof);
  await deps.audit(line, { approvalId: applied.approvalId, fix, matchedFixId: chosen.fix._id, score, proof, failure });
  await emit("auto-applied", "Seen this before. Fixed, here's the proof.", { ...matched, fixId: fix._id, proof: proved, approvalId: applied.approvalId, reason: line });
  await deps.notify(`Mend fixed ${failure.client} · ${failure.node} on its own. ${line}.`, applied.approvalId, fix).catch(() => {});
  return { status: "auto-applied", approvalId: applied.approvalId, fix, proof, score, line };
}
