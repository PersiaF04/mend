/**
 * What GET /api/incidents/:id/memory adds to the recorded query (#707): a proof receipt per match
 * (the fix's first proof, "50/50"), and the incident's Atlas documents by memory kind, the way
 * agent-memory docs name them: episodic (what happened), semantic (what was learned),
 * procedural (how to fix it, with its proof) and state (where the incident stands now).
 */
import type { Db } from "mongodb";
import { collections, COLLECTIONS } from "../core/db.ts";
import type { MemoryKind } from "../core/types.ts";
import type { MemoryRecord } from "../memory/similar.ts";

export interface ProofReceipt { proofId: string; passed: number; total: number; label: string; href: string }
export interface MemoryItem { kind: MemoryKind; label: string; collection: string; id: string; detail: string; runIds?: string[]; proofId?: string | null; status?: string }

export const KIND_LABEL: Record<MemoryKind, string> = {
  episodic: "What happened", semantic: "What Mend learned", procedural: "How to fix it", state: "Where it stands",
};

export async function memoryView(db: Db, at: { failureId?: string; changeId?: string }, memory: MemoryRecord) {
  const c = collections(db);
  const ids = memory.top.map((t) => t.fixId);
  const [proofs, failure, change, incident] = await Promise.all([
    c.proofs.find({ fixId: { $in: ids } }, { projection: { fixId: 1, passed: 1, failed: 1 } }).sort({ createdAt: 1 }).toArray(),
    at.failureId ? c.failures.findOne({ _id: at.failureId }) : null,
    at.changeId ? c.vendorChanges.findOne({ _id: at.changeId }) : null,
    at.changeId ? db.collection<{ _id: string; proofId?: string }>(COLLECTIONS.incidents).findOne({ _id: at.changeId }) : null,
  ]);
  const approval = incident?.proofId ? await c.approvals.find({ proofId: incident.proofId }).sort({ decidedAt: -1 }).limit(1).next() : null;
  const receipt = (fixId: string): ProofReceipt | null => {
    const p = proofs.find((x) => x.fixId === fixId); // the first proof: sorted oldest first
    return p ? { proofId: p._id, passed: p.passed, total: p.passed + p.failed, label: `${p.passed}/${p.passed + p.failed}`, href: `/api/proofs/${p._id}` } : null;
  };
  const top = memory.top.map((t) => ({ ...t, proof: receipt(t.fixId) }));
  const item = (kind: MemoryKind, rest: Omit<MemoryItem, "kind" | "label">): MemoryItem => ({ kind, label: KIND_LABEL[kind], ...rest });
  const kinds: MemoryItem[] = [
    ...(failure ? [item("episodic", { collection: COLLECTIONS.failures, id: failure._id, detail: failure.message, runIds: [failure.runId] })] : []),
    ...(change ? [item("semantic", { collection: COLLECTIONS.vendorChanges, id: change._id, detail: change.replacements.map((r) => `${r.from} → ${r.to}`).join("; ") || change.title })] : []),
    ...(top[0] ? [item("procedural", { collection: COLLECTIONS.fixes, id: top[0].fixId, detail: top[0].summary, proofId: top[0].proof?.proofId ?? null })] : []),
    ...(incident ? [item("state", { collection: COLLECTIONS.incidents, id: incident._id, detail: "the incident the change stream drives", proofId: incident.proofId ?? null, status: approval?.decision ?? (incident.proofId ? "awaiting approval" : "open") })] : []),
  ];
  return { top, matchedFix: top[0] ?? null, kinds };
}
