/**
 * The client proof report: what Mend watched and caught for one client (or all of them).
 * Pure: it takes documents already read from Atlas, so the page is always built from the database.
 */
import type { Approval, Failure, Fix, Impact, Proof, Run, Workflow } from "../core/types.ts";

export interface ReportData {
  workflows: Workflow[];
  runs: Run[];
  impacts: Impact[];
  failures: Failure[];
  fixes: Fix[];
  proofs: Proof[];
  approvals: Approval[];
}

export interface ProvenFix {
  workflow: string;
  client: string;
  summary: string;
  replayed: number;
  passed: number;
  approvedBy: string;
  approvedAt: Date;
}

export interface Report {
  client: string | undefined; // undefined: every client
  from: Date | undefined;
  to: Date | undefined;
  workflowsWatched: number;
  runsWatched: number;
  /** Workflows flagged before any of their runs failed on the change. */
  breaksCaughtBefore: number;
  /** Workflows that failed before Mend flagged them. */
  breaksAfter: number;
  fixesProven: ProvenFix[];
  /** Runs that reported success but wrote wrong data, which Mend's business checks flagged. */
  silentBreaksCaught: number;
  /** Failed or wrong-data runs on a workflow after its proven fix was approved. The promise is zero. */
  badRecordsAfterFix: number;
}

export function buildReport(data: ReportData, client?: string): Report {
  const mine = <T extends { client?: string }>(xs: T[]) => (client ? xs.filter((x) => x.client === client) : xs);
  const workflows = mine(data.workflows);
  const ids = new Set(workflows.map((w) => w._id));
  const inScope = <T extends { workflowId: string }>(xs: T[]) => xs.filter((x) => ids.has(x.workflowId));
  const runs = inScope(data.runs);
  const failures = inScope(data.failures);

  const firstFailure = new Map<string, number>();
  for (const f of failures) {
    const t = f.occurredAt.getTime();
    if (t < (firstFailure.get(f.workflowId) ?? Infinity)) firstFailure.set(f.workflowId, t);
  }
  const flagged = new Map<string, number>();
  for (const i of inScope(data.impacts)) {
    const t = i.detectedAt.getTime();
    if (t < (flagged.get(i.workflowId) ?? Infinity)) flagged.set(i.workflowId, t);
  }
  let before = 0;
  for (const [wf, t] of flagged) if (t <= (firstFailure.get(wf) ?? Infinity)) before++;
  const after = new Set(failures.map((f) => f.workflowId).filter((wf) => (flagged.get(wf) ?? Infinity) > firstFailure.get(wf)!)).size;

  const name = new Map(workflows.map((w) => [w._id, w]));
  const fixes = new Map(inScope(data.fixes).map((f) => [f._id, f]));
  const proofs = new Map(data.proofs.map((p) => [p._id, p]));
  const fixesProven: ProvenFix[] = [];
  const fixedAt = new Map<string, number>();
  for (const a of data.approvals) {
    const fix = fixes.get(a.fixId);
    const proof = proofs.get(a.proofId);
    if (a.decision !== "approved" || !fix || !proof || proof.verdict !== "green") continue;
    const wf = name.get(fix.workflowId)!;
    const t = (a.appliedAt ?? a.decidedAt).getTime();
    if (t < (fixedAt.get(fix.workflowId) ?? Infinity)) fixedAt.set(fix.workflowId, t);
    fixesProven.push({ workflow: wf.name, client: wf.client, summary: fix.summary, replayed: proof.runs.length, passed: proof.passed, approvedBy: a.by, approvedAt: a.decidedAt });
  }
  fixesProven.sort((x, y) => x.approvedAt.getTime() - y.approvedAt.getTime());

  const times = runs.map((r) => r.startedAt.getTime());
  return {
    client,
    from: times.length ? new Date(Math.min(...times)) : undefined,
    to: times.length ? new Date(Math.max(...times)) : undefined,
    workflowsWatched: workflows.length,
    runsWatched: runs.length,
    breaksCaughtBefore: before,
    breaksAfter: after,
    fixesProven,
    silentBreaksCaught: failures.filter((f) => f.kind === "silent-wrong-data").length,
    badRecordsAfterFix: failures.filter((f) => f.occurredAt.getTime() > (fixedAt.get(f.workflowId) ?? Infinity)).length,
  };
}
