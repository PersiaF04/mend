/**
 * Every collection that holds workspace data, and how to find one workspace's rows in it.
 * Export and delete both walk this list, so a new collection is covered by adding it here.
 */
import type { Db, Document, Filter } from "mongodb";
import { workspaceThreadPrefix } from "../../agent/thread.ts";
import { COLLECTIONS } from "../../core/db.ts";
import { PRODUCT } from "../db.ts";

export interface Scoped { name: string; filter: (ws: string) => Filter<Document> }

const byField = (name: string, field = "workspaceId"): Scoped => ({ name, filter: (ws) => ({ [field]: ws }) });
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** LangGraph agent state (MongoDBSaver), found by the workspace prefix on its thread id (#485). */
const byThread = (name: string): Scoped => ({ name, filter: (ws) => ({ thread_id: { $regex: `^${escape(workspaceThreadPrefix(ws))}` } }) });

/** `vendor_changes` is shared vendor knowledge, not workspace data, so it is not listed. */
export const SCOPED: readonly Scoped[] = [
  byField(PRODUCT.workspaces, "_id"),
  byField(PRODUCT.members),
  byField(PRODUCT.invites),
  byField(PRODUCT.clients),
  byField(PRODUCT.connections),
  byField(PRODUCT.audit),
  byField(COLLECTIONS.workflows),
  byField(COLLECTIONS.runs),
  byField(COLLECTIONS.impacts),
  byField(COLLECTIONS.failures),
  byField(COLLECTIONS.investigations),
  byField(COLLECTIONS.fixes),
  byField(COLLECTIONS.proofs),
  byField(COLLECTIONS.approvals),
  byField(COLLECTIONS.proposedFixes),
  byField(COLLECTIONS.matches),
  byField(COLLECTIONS.autofixEvents),
  byField("notification_settings"),
  byField("autofix_settings", "_id"), // one document per workspace, keyed by its id
  byField("run_daily", "meta.workspaceId"), // 90-day history (src/history)
  byField("past_changes"),
  byField("incidents"),
  byThread("checkpoints"),
  byThread("checkpoint_writes"),
];

const SECRET_KEY = /secret|token|password|passwd|api[_-]?key|authorization|cookie|credential/i;
const KEEP = new Set(["secretLast4"]);
export const REDACTED = "[redacted]";

/** A deep copy with every secret-looking field replaced; sealed envelopes never leave the server. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value instanceof Date || value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY.test(k) && !KEEP.has(k) ? REDACTED : redact(v);
  return out;
}

/** Every scoped document for `ws`, redacted, keyed by collection name. Missing collections give []. */
export async function exportWorkspace(db: Db, ws: string): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const s of SCOPED) out[s.name] = (await db.collection(s.name).find(s.filter(ws)).toArray()).map(redact);
  return out;
}

/** Deletes every scoped document for `ws` (#375), the workspace document last. Returns the count per collection. */
export async function deleteWorkspaceData(db: Db, ws: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const order = [...SCOPED.slice(1), SCOPED[0]!]; // the workspace row goes last, so a failure leaves it findable for a retry
  for (const s of order) counts[s.name] = (await db.collection(s.name).deleteMany(s.filter(ws))).deletedCount;
  return counts;
}
