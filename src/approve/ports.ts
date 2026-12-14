/**
 * Ports for lane 5 (approve): the interfaces the approver depends on, so every
 * implementation (Mongo store, real platform adapters, Slack) is injected and
 * swappable. Real adapters land in src/adapters; until then callers inject fakes.
 */
import type { Approval, Fix, Platform } from "../core/types.ts";

/** Persistence for `approvals` docs. The Mongo implementation lives outside this lane. */
export interface ApprovalStore {
  insert(approval: Approval): Promise<void>;
  update(id: string, patch: Partial<Approval>): Promise<void>;
  get(id: string): Promise<Approval | undefined>;
}

/** One platform's apply result (n8n real; Make and Zapier recorded fakes). */
export interface ApplyResult {
  platform: Platform;
  ok: boolean;
  detail?: string;
}

/** Applies a fix to one platform. Real implementations wrap src/adapters. */
export interface FixApplier {
  platform: Platform;
  apply(fix: Fix): Promise<ApplyResult>;
}

/** Audit hook (slice e): called with each stored approval and the fix it decided on. */
export type AuditHook = (approval: Approval, fix: Fix) => Promise<unknown>;

/** In-memory store for tests and for running before the Mongo wiring lands. */
export function memoryStore(): ApprovalStore {
  const docs = new Map<string, Approval>();
  return {
    async insert(approval) {
      docs.set(approval._id, approval);
    },
    async update(id, patch) {
      const doc = docs.get(id);
      if (doc) docs.set(id, { ...doc, ...patch });
    },
    async get(id) {
      return docs.get(id);
    },
  };
}
