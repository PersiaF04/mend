/**
 * The digest (#371): what Mend did for a workspace over a window, from real documents.
 * Changes caught (impacts), breaks seen (failures), fixes proven (green proofs) and
 * decisions (approvals). Scoped through the workspace's workflows, so it works whether
 * or not older documents carry `workspaceId`.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { Approval, Failure, Impact, Proof, VendorChange } from "../core/types.ts";

export type DigestFrequency = "daily" | "weekly";

export interface Digest {
  workspaceId: string;
  from: Date;
  to: Date;
  /** One row per vendor change that touched this workspace, most workflows first. */
  changes: { changeId: string; title: string; workflows: number; clients: string[] }[];
  workflowsFlagged: number;
  breaks: number;
  silentBreaks: number;
  fixesProven: number;
  runsReplayed: number;
  approved: number;
  rejected: number;
  applied: number;
}

export interface DigestInput {
  impacts: Impact[];
  failures: Failure[];
  proofs: Proof[];
  approvals: Approval[];
  changes: Pick<VendorChange, "_id" | "vendor" | "title">[];
}

/** The window ending at `now`: the last 24 hours or the last 7 days. */
export function digestWindow(frequency: DigestFrequency, now = new Date()): { from: Date; to: Date } {
  const days = frequency === "daily" ? 1 : 7;
  return { from: new Date(now.getTime() - days * 86_400_000), to: now };
}

/** Pure: counts the documents (already scoped to the workspace and window). */
export function summarize(workspaceId: string, from: Date, to: Date, d: DigestInput): Digest {
  const byChange = new Map<string, { workflows: Set<string>; clients: Set<string> }>();
  for (const i of d.impacts) {
    const row = byChange.get(i.changeId) ?? { workflows: new Set(), clients: new Set() };
    row.workflows.add(i.workflowId);
    row.clients.add(i.client);
    byChange.set(i.changeId, row);
  }
  const titles = new Map(d.changes.map((c) => [c._id, `${c.vendor}: ${c.title}`]));
  const changes = [...byChange]
    .map(([changeId, r]) => ({ changeId, title: titles.get(changeId) ?? changeId, workflows: r.workflows.size, clients: [...r.clients].sort() }))
    .sort((a, b) => b.workflows - a.workflows || a.title.localeCompare(b.title));
  const green = d.proofs.filter((p) => p.verdict === "green");
  return {
    workspaceId, from, to, changes,
    workflowsFlagged: new Set(d.impacts.map((i) => i.workflowId)).size,
    breaks: d.failures.filter((f) => f.kind === "error").length,
    silentBreaks: d.failures.filter((f) => f.kind === "silent-wrong-data").length,
    fixesProven: new Set(green.map((p) => p.fixId)).size,
    runsReplayed: d.proofs.reduce((n, p) => n + p.runs.length, 0),
    approved: d.approvals.filter((a) => a.decision === "approved").length,
    rejected: d.approvals.filter((a) => a.decision === "rejected").length,
    applied: d.approvals.filter((a) => a.appliedAt).length,
  };
}

/** Reads the window's documents for the workspace's workflows and summarizes them. */
export async function loadDigest(db: Db, workspaceId: string, window: { from: Date; to: Date }): Promise<Digest> {
  const c = collections(db);
  const workflowIds = (await c.workflows.find({ workspaceId }, { projection: { _id: 1 } }).toArray()).map((w) => w._id);
  const mine = { workflowId: { $in: workflowIds } };
  const span = { $gte: window.from, $lt: window.to };
  const fixIds = (await c.fixes.find(mine, { projection: { _id: 1 } }).toArray()).map((f) => f._id);
  const [impacts, failures, proofs, approvals] = await Promise.all([
    c.impacts.find({ ...mine, detectedAt: span }).toArray(),
    c.failures.find({ ...mine, occurredAt: span }, { projection: { embedding: 0 } }).toArray(),
    c.proofs.find({ ...mine, createdAt: span }).toArray(),
    c.approvals.find({ fixId: { $in: fixIds }, decidedAt: span }).toArray(),
  ]);
  const changeIds = [...new Set(impacts.map((i) => i.changeId))];
  const changes = await c.vendorChanges.find({ _id: { $in: changeIds } }, { projection: { _id: 1, vendor: 1, title: 1 } }).toArray();
  return summarize(workspaceId, window.from, window.to, { impacts, failures, proofs, approvals, changes });
}
