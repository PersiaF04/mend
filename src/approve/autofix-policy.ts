/**
 * The auto-fix policy (#658): when a new break matches a past *approved* fix closely
 * enough, and that fix proves 100% green on this automation's own past runs, Mend
 * applies it without waiting for a person. Everything else goes to a person, as before.
 *
 * A workspace setting: on by default for the demo workspace, off elsewhere.
 */
import type { Db } from "mongodb";
import { z } from "zod";
import type { Approval, Proof } from "../core/types.ts";
import { recordAudit } from "../product/audit.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { sendJson } from "../product/http.ts";
import type { Route } from "../product/route.ts";

/** Atlas Vector Search's cosine score, (1 + cos) / 2: a near-identical break scores above 0.85. */
export const DEFAULT_THRESHOLD = 0.85;

export const AutoFixInputSchema = z.object({
  enabled: z.boolean(),
  threshold: z.number().min(0.5).max(1).default(DEFAULT_THRESHOLD),
});
export type AutoFixSettings = z.infer<typeof AutoFixInputSchema>;

export const AUTOFIX_SETTINGS = "autofix_settings";

export const defaultAutoFix = (workspaceId: string): AutoFixSettings => ({ enabled: workspaceId === DEMO_WORKSPACE_ID, threshold: DEFAULT_THRESHOLD });

export async function loadAutoFix(db: Db, workspaceId: string): Promise<AutoFixSettings> {
  const saved = await db.collection<{ _id: string }>(AUTOFIX_SETTINGS).findOne({ _id: workspaceId });
  const parsed = AutoFixInputSchema.safeParse(saved);
  return parsed.success ? parsed.data : defaultAutoFix(workspaceId);
}

/** What happened to a remembered fix since it was approved. */
export interface FixHistory {
  approved: boolean;
  rejected: boolean;
  rolledBack: boolean;
}

export function historyOf(approvals: Pick<Approval, "decision" | "rolledBackAt">[]): FixHistory {
  return {
    approved: approvals.some((a) => a.decision === "approved"),
    rejected: approvals.some((a) => a.decision === "rejected"),
    rolledBack: approvals.some((a) => a.rolledBackAt != null),
  };
}

export type Verdict = { auto: true } | { auto: false; reason: string };

/** Before proving: is this match one Mend may reuse on its own? */
export function matchVerdict(settings: AutoFixSettings, score: number, history: FixHistory): Verdict {
  if (!settings.enabled) return { auto: false, reason: "auto-fix is off for this workspace" };
  if (history.rolledBack) return { auto: false, reason: "this fix was rolled back once; a person decides" };
  if (history.rejected) return { auto: false, reason: "this fix was rejected once; a person decides" };
  if (!history.approved) return { auto: false, reason: "this fix was never approved by a person" };
  if (!(score >= settings.threshold)) return { auto: false, reason: `match score ${score.toFixed(2)} is below ${settings.threshold.toFixed(2)}` };
  return { auto: true };
}

/** After proving: only a proof where every past run passed. */
export function proofVerdict(proof: Pick<Proof, "runs" | "passed" | "failed" | "verdict">): Verdict {
  const total = proof.runs.length;
  if (total === 0) return { auto: false, reason: "no past runs to prove it on" };
  if (proof.verdict !== "green" || proof.failed > 0 || proof.passed !== total)
    return { auto: false, reason: `proof is ${proof.passed}/${total}, not fully green` };
  return { auto: true };
}

/** The audit log line: "Mend fixed (matched #fix-id, score 0.93, 50/50 proven)". */
export const auditLine = (fixId: string, score: number, proof: Pick<Proof, "runs" | "passed">) =>
  `Mend fixed (matched #${fixId}, score ${score.toFixed(2)}, ${proof.passed}/${proof.runs.length} proven)`;

export const autoFixRoutes: Route[] = [
  [
    "GET",
    /^\/api\/settings\/autofix$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await loadAutoFix(ctx.db, session.ws));
    },
  ],
  [
    "PUT",
    /^\/api\/settings\/autofix$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(AutoFixInputSchema);
      await ctx.db.collection<{ _id: string }>(AUTOFIX_SETTINGS).replaceOne({ _id: session.ws }, { _id: session.ws, ...body, updatedAt: ctx.now(), updatedBy: session.uid }, { upsert: true });
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "update", target: { type: "autofix_settings", id: session.ws }, detail: body });
      sendJson(ctx.res, 200, body);
    },
  ],
];
