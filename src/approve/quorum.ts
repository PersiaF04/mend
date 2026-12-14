/**
 * The two-person approval quorum (lane 5, issue #45): for a big client, one
 * person's Approve isn't enough — the fix applies only after a second,
 * different person approves. A wrapper around the approver: `decide` takes the
 * same input, but the first "approved" only records a pending slot in the
 * store; an approval by someone else calls the inner approver and applies.
 *
 * One person can always reject — a rejection goes straight through — and the
 * same person can never be their own second approver. `required` defaults to 2
 * (the two-person rule); set it to 1 to bypass the quorum. The store holds one
 * pending slot per fix, so the quorum enforces up to two distinct approvers.
 * A fix is decided once (#558): after it is rejected or applied, later
 * decisions change nothing, so a rejection is terminal and nothing applies twice.
 */
import { randomUUID } from "node:crypto";
import type { Approval } from "../core/types.ts";
import type { DecideInput } from "./approve.ts";

/** A first approval waiting for a second, different approver. */
export interface PendingApproval {
  fixId: string;
  firstBy: string;
  firstAt: Date;
  approvalId: string;
}

/** Persistence for pending approvals. The Mongo implementation lives outside this lane. */
export interface QuorumStore {
  insert(p: PendingApproval): Promise<void>;
  get(fixId: string): Promise<PendingApproval | undefined>;
  remove(fixId: string): Promise<void>;
  /** Marks the fix decided for good; later decisions are no-ops. */
  close(fixId: string, outcome: "approved" | "rejected"): Promise<void>;
  closed(fixId: string): Promise<"approved" | "rejected" | undefined>;
}

/** The inner approver's decide, with the same input shape as makeApprover's. */
export interface QuorumApprover {
  decide(input: DecideInput): Promise<{ approval: Approval; applied: unknown[] }>;
}

/**
 * What the quorum's decide returns. `pending` is true while the fix waits for a
 * second approver; `needed` is how many more distinct approvals it needs;
 * `samePerson` flags a second approval attempt by the first approver.
 */
export interface QuorumResult {
  approval?: Approval;
  applied?: unknown[];
  pending: boolean;
  needed?: number;
  samePerson?: boolean;
  /** Set when the fix was already decided: the earlier outcome, and nothing was done. */
  closed?: "approved" | "rejected";
}

export function makeQuorum({
  approver,
  store,
  newId = () => `ap-${randomUUID()}`,
  now = () => new Date(),
  required = 2,
}: {
  approver: QuorumApprover;
  store: QuorumStore;
  newId?: () => string;
  now?: () => Date;
  required?: number;
}) {
  async function decide(input: DecideInput): Promise<QuorumResult> {
    const done = await store.closed(input.fix._id);
    if (done) return { pending: false, closed: done };
    // One person can always reject; a single-approver quorum never waits.
    if (input.decision !== "approved" || required <= 1) {
      await store.remove(input.fix._id);
      await store.close(input.fix._id, input.decision);
      const { approval, applied } = await approver.decide(input);
      return { approval, applied, pending: false };
    }
    const pending = await store.get(input.fix._id);
    if (!pending) {
      await store.insert({
        fixId: input.fix._id,
        firstBy: input.by,
        firstAt: now(),
        approvalId: newId(),
      });
      return { pending: true, needed: 1 };
    }
    // The same person can't be their own second approver.
    if (input.by === pending.firstBy) {
      return { pending: true, needed: 1, samePerson: true };
    }
    await store.remove(input.fix._id);
    await store.close(input.fix._id, "approved");
    const { approval, applied } = await approver.decide(input);
    return { approval, applied, pending: false };
  }

  return { decide };
}

/** In-memory pending store for tests and for running before the Mongo wiring lands. */
export function memoryQuorumStore(): QuorumStore {
  const docs = new Map<string, PendingApproval>();
  const decided = new Map<string, "approved" | "rejected">();
  return {
    async insert(p) {
      docs.set(p.fixId, p);
    },
    async get(fixId) {
      return docs.get(fixId);
    },
    async remove(fixId) {
      docs.delete(fixId);
    },
    async close(fixId, outcome) {
      decided.set(fixId, outcome);
    },
    async closed(fixId) {
      return decided.get(fixId);
    },
  };
}
