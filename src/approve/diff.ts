/**
 * Apply diff record (lane 5, #42): after a fix is applied, `buildDiff` crosses
 * the fix's patch list with the per-platform apply results into one doc so the
 * UI and the audit trail can show exactly what changed on which platform and
 * whether it took. `markRolledBack` stamps the doc when a rollback lands.
 */
import type { Fix, Platform } from "../core/types.ts";
import type { ApplyResult } from "./ports.ts";

/** One patch as applied (or not) on one platform. */
export interface AppliedPatch {
  platform: Platform;
  node: string;
  before: string;
  after: string;
  ok: boolean;
}

/** What one approved apply changed, per platform; `_id` is `diff-<approvalId>`. */
export interface ApplyDiff {
  _id: string;
  approvalId: string;
  applied: AppliedPatch[];
  appliedAt: Date;
  rolledBackAt?: Date;
}

/** Persistence for apply-diff docs; the Mongo implementation lives outside this lane. */
export interface DiffStore {
  insert(diff: ApplyDiff): Promise<void>;
  update(id: string, patch: Partial<ApplyDiff>): Promise<void>;
}

/** Cross `fix.patches` with `results`: one AppliedPatch per (platform × patch). */
export function buildDiff(
  approvalId: string,
  fix: Fix,
  results: ApplyResult[],
  opts?: { now?: () => Date },
): ApplyDiff {
  const applied: AppliedPatch[] = [];
  for (const result of results) {
    for (const patch of fix.patches) {
      applied.push({
        platform: result.platform,
        node: patch.node,
        before: patch.before,
        after: patch.after,
        ok: result.ok,
      });
    }
  }
  return {
    _id: `diff-${approvalId}`,
    approvalId,
    applied,
    appliedAt: (opts?.now ?? (() => new Date()))(),
  };
}

/** Builds the diff for an apply and persists it; returns what was stored. */
export function makeDiffRecorder(
  store: DiffStore,
): (approvalId: string, fix: Fix, results: ApplyResult[]) => Promise<ApplyDiff> {
  return async (approvalId, fix, results) => {
    const diff = buildDiff(approvalId, fix, results);
    await store.insert(diff);
    return diff;
  };
}

/** Stamp the diff when a rollback re-applies the pre-fix state (wired up by rollback). */
export async function markRolledBack(
  store: DiffStore,
  approvalId: string,
  now: () => Date = () => new Date(),
): Promise<void> {
  await store.update(`diff-${approvalId}`, { rolledBackAt: now() });
}

/** In-memory store for tests and for running before the Mongo wiring lands. */
export function memoryDiffStore(): DiffStore & { get(id: string): ApplyDiff | undefined } {
  const docs = new Map<string, ApplyDiff>();
  return {
    async insert(diff) {
      docs.set(diff._id, diff);
    },
    async update(id, patch) {
      const doc = docs.get(id);
      if (doc) docs.set(id, { ...doc, ...patch });
    },
    get(id) {
      return docs.get(id);
    },
  };
}
