/**
 * One-tap undo for an auto-fix (#658): POST /api/autofix/:approvalId/undo rolls the
 * platform back, stamps rolledBackAt (so the policy never reuses that fix), audits it
 * and emits the `undone` step. The demo user may undo in the demo workspace.
 */
import type { AutoFixEvent } from "../approve/autofix.ts";
import { loadAutoFix } from "../approve/autofix-policy.ts";
import { requireRole } from "../auth/session.ts";
import { collections } from "../core/db.ts";
import { recordAudit } from "../product/audit.ts";
import { DEMO_USER, DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { HttpError, sendJson } from "../product/http.ts";
import type { Route } from "../product/route.ts";
import { atlasApprover } from "./autofix.ts";

export const autoFixUndoRoutes: Route[] = [
  [
    "POST",
    /^\/api\/autofix\/([\w.@:-]+)\/undo$/,
    async (ctx) => {
      const { session, member } = await ctx.auth("viewer");
      if (session.uid !== DEMO_USER) requireRole(member.role, "engineer");
      const c = collections(ctx.db);
      const approval = await c.approvals.findOne({ _id: ctx.params[0] ?? "" });
      const fix = approval?.channel === "auto" ? await c.proposedFixes.findOne({ _id: approval.fixId }) : null;
      if (!approval || !fix || (fix.workspaceId ?? DEMO_WORKSPACE_ID) !== session.ws) throw new HttpError(404, "not_found", "no auto-fix with that id");
      if (approval.rolledBackAt) throw new HttpError(409, "already_undone", "this auto-fix was already undone");
      const applied = await atlasApprover(ctx.db, ctx.env).rollback(approval, fix);
      const undone = applied.every((r) => r.ok);
      if (undone) {
        const failure = fix.failureId ? await c.failures.findOne({ _id: fix.failureId }) : null;
        // The gate stays on screen after an undo (#729), with undo spent: the fix can't be auto-applied again.
        const prior = (await c.autofixEvents.findOne({ _id: `autofix-${fix.failureId}-auto-applied` })) as Partial<AutoFixEvent> | null;
        const gated = prior?.gate && { changeId: prior.changeId, gate: { ...prior.gate, undoReady: false }, autoApply: false, blockedBy: ["undoReady" as const] };
        const event: Omit<AutoFixEvent, "_id"> = {
          ...(fix.workspaceId && { workspaceId: fix.workspaceId }), step: "undone", failureId: fix.failureId ?? "", workflowId: fix.workflowId,
          client: failure?.client ?? "", fixId: fix._id, matchedFixId: fix._id.split("@")[0], approvalId: approval._id,
          threshold: (await loadAutoFix(ctx.db, session.ws)).threshold, message: "Undone. Mend won't reuse this fix on its own again.", at: ctx.now(), ...gated,
        };
        await c.autofixEvents.replaceOne({ _id: `autofix-${fix.failureId}-undone` }, event, { upsert: true });
        await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "update", target: { type: "fix", id: fix._id }, detail: { text: `Undid Mend's auto-fix ${fix._id}`, approvalId: approval._id, rolledBack: true } });
      }
      sendJson(ctx.res, undone ? 200 : 502, { undone, applied });
    },
  ],
];
