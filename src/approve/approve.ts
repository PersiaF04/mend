/**
 * The approve service (lane 5): every channel (Slack button, in-app endpoint,
 * phone page) funnels a decision into `decide`, which records an `approvals`
 * doc and, on approval, applies the fix across every platform. `rollback`
 * re-applies the pre-fix state by swapping each patch's before/after.
 *
 * Never auto-applies: only an explicit "approved" decision touches a platform.
 */
import { randomUUID } from "node:crypto";
import { ApprovalSchema, type Approval, type Fix } from "../core/types.ts";
import type { ApplyResult, ApprovalStore, AuditHook, FixApplier } from "./ports.ts";

export interface DecideInput {
  fix: Fix;
  proofId: string;
  decision: "approved" | "rejected";
  by: string;
  channel: Approval["channel"];
}

export interface Approver {
  decide(input: DecideInput): Promise<{ approval: Approval; applied: ApplyResult[] }>;
  rollback(approval: Approval, fix: Fix): Promise<ApplyResult[]>;
}

export function makeApprover({
  store,
  appliers = [],
  audit,
  newId = () => `ap-${randomUUID()}`,
  now = () => new Date(),
}: {
  store: ApprovalStore;
  appliers?: FixApplier[];
  audit?: AuditHook;
  newId?: () => string;
  now?: () => Date;
}): Approver {
  async function decide(input: DecideInput) {
    const approval = ApprovalSchema.parse({
      _id: newId(),
      ...(input.fix.workspaceId && { workspaceId: input.fix.workspaceId }),
      fixId: input.fix._id,
      proofId: input.proofId,
      decision: input.decision,
      by: input.by,
      channel: input.channel,
      decidedAt: now(),
    });
    await store.insert(approval);
    if (audit) await audit(approval, input.fix);
    let applied: ApplyResult[] = [];
    if (approval.decision === "approved") {
      applied = await Promise.all(appliers.map((a) => a.apply(input.fix)));
      if (applied.every((r) => r.ok)) {
        approval.appliedAt = now();
        await store.update(approval._id, { appliedAt: approval.appliedAt });
      }
    }
    return { approval, applied };
  }

  /** Stamps rolledBackAt once every platform took the reverse patch, so memory never reuses it (#658). */
  async function rollback(approval: Approval, fix: Fix) {
    const reverse: Fix = {
      ...fix,
      patches: fix.patches.map((p) => ({ node: p.node, before: p.after, after: p.before })),
    };
    const results = await Promise.all(appliers.map((a) => a.apply(reverse)));
    if (results.every((r) => r.ok)) await store.update(approval._id, { rolledBackAt: now() });
    return results;
  }

  return { decide, rollback };
}
