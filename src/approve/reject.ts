/**
 * The reject path (lane 5): a rejected decision records why ("not during
 * freeze week") and produces the one plain-words line every channel shows.
 * Rejecting never touches a platform — `decide` already skips apply; this
 * module only keeps the note and the words.
 */
import type { Approval } from "../core/types.ts";
import type { ApplyResult } from "./ports.ts";

/** A stored note on why a fix was rejected, keyed `rej-<approvalId>`. */
export interface Rejection {
  _id: string;
  approvalId: string;
  reason?: string;
  by: string;
  rejectedAt: Date;
}

/** Persistence for `rejections` docs. The Mongo implementation lives outside this lane. */
export interface RejectionStore {
  insert(rejection: Rejection): Promise<void>;
  get(id: string): Promise<Rejection | undefined>;
}

/** In-memory store for tests and for running before the Mongo wiring lands. */
export function memoryRejectionStore(): RejectionStore {
  const docs = new Map<string, Rejection>();
  return {
    async insert(rejection) {
      docs.set(rejection._id, rejection);
    },
    async get(id) {
      return docs.get(id);
    },
  };
}

/** Records why an approval was rejected. The approval itself is already stored by `decide`. */
export async function recordRejection(
  store: RejectionStore,
  approval: Approval,
  reason?: string,
  now: () => Date = () => new Date(),
): Promise<Rejection> {
  const rejection: Rejection = {
    _id: `rej-${approval._id}`,
    approvalId: approval._id,
    reason,
    by: approval.by,
    rejectedAt: now(),
  };
  await store.insert(rejection);
  return rejection;
}

/** The one line every channel (Slack callback, in-app, phone) can show after a decision. */
export function outcomeText(approval: Approval, applied: ApplyResult[] = []): string {
  if (approval.decision === "rejected") {
    return `Rejected by ${approval.by} — nothing was changed.`;
  }
  const failed = applied.filter((r) => !r.ok);
  if (failed.length === 0) {
    return `Approved by ${approval.by} — the fix is live on ${applied.length} platforms.`;
  }
  const names = failed.map((r) => r.platform).join(" and ");
  return `Approved by ${approval.by} — ${applied.length - failed.length} of ${applied.length} platforms updated; ${names} need a retry.`;
}
