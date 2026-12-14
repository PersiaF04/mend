/**
 * Change streams drive Mend: a vendor change written to `vendor_changes` runs the
 * impact analysis, and every stage document written afterwards is pushed to the UI
 * over SSE the moment Atlas sees it (no polling).
 */
import type { ChangeStream, ChangeStreamDocument, Db, Document } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";
import { VendorChangeSchema, type VendorChange } from "../core/types.ts";
import type { EventHub, Stage } from "./sse.ts";

/** Which collection's writes announce which stage. `matches` is the memory lane's similar() hits. */
export const STAGE_BY_COLLECTION: Record<string, Stage> = {
  [COLLECTIONS.impacts]: "flagged",
  [COLLECTIONS.matches]: "matched",
  [COLLECTIONS.proofs]: "proved",
  [COLLECTIONS.approvals]: "approved",
};

export interface StreamDeps {
  hub: Pick<EventHub, "publish">;
  /** Called once per shipped change; in production, analyzeChange then the orchestrator. */
  onChange(change: VendorChange): Promise<void>;
  log?: (level: "info" | "error", msg: string, extra?: Record<string, unknown>) => void;
}

/** Routes one change event. Exported so it can be tested without a replica set. */
export async function route(ev: ChangeStreamDocument<Document>, deps: StreamDeps): Promise<void> {
  if (!("ns" in ev) || !("fullDocument" in ev) || !ev.fullDocument) return;
  const collection = ev.ns.coll ?? "";
  if (collection === COLLECTIONS.vendorChanges) {
    if (ev.operationType !== "insert" && ev.operationType !== "replace") return;
    const change = VendorChangeSchema.parse(ev.fullDocument);
    deps.log?.("info", "change shipped", { changeId: change._id });
    await deps.onChange(change);
    return;
  }
  const stage = STAGE_BY_COLLECTION[collection];
  if (stage) deps.hub.publish({ stage, collection, doc: ev.fullDocument });
}

/** One database-level stream over the watched collections. Close it to stop. */
export function watchStages(db: Db, deps: StreamDeps): ChangeStream {
  const watched = [COLLECTIONS.vendorChanges, ...Object.keys(STAGE_BY_COLLECTION)];
  const stream = db.watch(
    [{ $match: { "ns.coll": { $in: watched }, operationType: { $in: ["insert", "update", "replace"] } } }],
    { fullDocument: "updateLookup" },
  );
  stream.on("change", (ev) => {
    route(ev, deps).catch((err: Error) => deps.log?.("error", "stream handler failed", { error: err.message }));
  });
  stream.on("error", (err) => deps.log?.("error", "change stream error", { error: err.message }));
  return stream;
}
