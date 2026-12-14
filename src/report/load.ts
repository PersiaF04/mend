/**
 * Reads the report's documents from Atlas, through lane 0's collections. A client filter is
 * pushed down to the queries that carry `client`; buildReport scopes the rest by workflow.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { ReportData } from "./report.ts";

export async function loadReportData(db: Db, client?: string): Promise<ReportData> {
  const c = collections(db);
  const q = client ? { client } : {};
  const [workflows, runs, impacts, failures, fixes, proofs, approvals] = await Promise.all([
    c.workflows.find(q).toArray(),
    c.runs.find(q, { projection: { steps: 0 } }).toArray(),
    c.impacts.find(q).toArray(),
    c.failures.find(q, { projection: { embedding: 0 } }).toArray(),
    c.fixes.find({}, { projection: { embedding: 0, patchedDefinition: 0 } }).toArray(),
    c.proofs.find({}).toArray(),
    c.approvals.find({}).toArray(),
  ]);
  return { workflows, runs: runs.map((r) => ({ ...r, steps: [] })), impacts, failures, fixes, proofs, approvals };
}
