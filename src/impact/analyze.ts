import type { AnyBulkWriteOperation, Db } from "mongodb";
import { collections } from "../core/db.ts";
import { WorkflowSchema, type Impact, type VendorChange } from "../core/types.ts";
import { fieldPathFilter, matchImpacts } from "./match.ts";

export interface BlastRadius {
  workflows: number;
  clients: number;
  platforms: number;
}

/** Distinct workflows, clients and platforms a set of impacts touches: the opening shot of the demo. */
export function blastRadius(impacts: Pick<Impact, "workflowId" | "client" | "platform">[]): BlastRadius {
  const n = (k: "workflowId" | "client" | "platform") => new Set(impacts.map((i) => i[k])).size;
  return { workflows: n("workflowId"), clients: n("client"), platforms: n("platform") };
}

/**
 * Flags every workflow a vendor change touches, before anything fails: an indexed
 * pre-filter on `workflows.fieldPaths`, then matchImpacts, then one bulk upsert into
 * `impacts`. Re-running is idempotent and keeps the first `detectedAt`.
 */
export async function analyzeChange(db: Db, change: VendorChange, now = new Date()): Promise<Impact[]> {
  const { workflows, impacts } = collections(db);
  const candidates = await workflows.find(fieldPathFilter(change)).toArray();
  const found = matchImpacts(change, candidates.map((w) => WorkflowSchema.parse(w)), now);
  if (found.length) {
    const ops: AnyBulkWriteOperation<Impact>[] = found.map(({ _id, detectedAt, ...rest }) => ({
      updateOne: { filter: { _id }, update: { $set: rest, $setOnInsert: { detectedAt } }, upsert: true },
    }));
    await impacts.bulkWrite(ops, { ordered: false });
  }
  return found;
}
