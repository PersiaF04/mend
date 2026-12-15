/**
 * Change streams drive Mend: a vendor change written to `vendor_changes` runs the
 * impact analysis, and every stage document written afterwards is pushed to the UI
 * over SSE the moment Atlas sees it (no polling).
 */
import type { ChangeStream, ChangeStreamDocument, Db, Document } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";
import { VendorChangeSchema, type VendorChange } from "../core/types.ts";
import { STAGE_EVENT_KINDS, type EventHub, type Stage, type StageEventKind } from "./sse.ts";

/** Which collection's writes announce which stage. `matches` is the memory lane's similar() hits. */
export const STAGE_BY_COLLECTION: Record<string, Stage> = {
  [COLLECTIONS.impacts]: "flagged",
  [COLLECTIONS.matches]: "matched",
  [COLLECTIONS.proofs]: "proved",
  [COLLECTIONS.approvals]: "approved",
  [COLLECTIONS.autofixEvents]: "autofix", // #658: doc.step is matched | proving | auto-applied | needs-person | undone
};

/** The SSE event a write announces: its pipeline stage, or a stage_events document's `kind`. */
export function stageOf(collection: string, doc: unknown): Stage | StageEventKind | undefined {
  if (collection !== COLLECTIONS.stageEvents) return STAGE_BY_COLLECTION[collection];
  const kind = (doc as { kind?: unknown } | null | undefined)?.kind;
  return STAGE_EVENT_KINDS.find((k) => k === kind);
}

export interface AtlasFrame { type: "atlas"; coll: string; op: string; id: string; at: string }

/** One rail tick: which collection, which operation, which document, and when Atlas wrote it (#667). */
export function atlasFrame(ev: ChangeStreamDocument): AtlasFrame | undefined {
  if (!("ns" in ev) || !("documentKey" in ev)) return undefined;
  const wall = "wallTime" in ev && ev.wallTime instanceof Date ? ev.wallTime : undefined;
  const at = wall ?? ("clusterTime" in ev && ev.clusterTime ? new Date(ev.clusterTime.getHighBits() * 1000) : new Date());
  return { type: "atlas", coll: ev.ns.coll ?? "", op: ev.operationType, id: String((ev.documentKey as { _id?: unknown })._id), at: at.toISOString() };
}

export interface StreamDeps {
  hub: Pick<EventHub, "publish"> & Pick<Partial<EventHub>, "frame">;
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
  const rail = atlasFrame(ev);
  if (rail) deps.hub.frame?.("atlas", rail);
  const stage = stageOf(collection, ev.fullDocument);
  if (stage) deps.hub.publish({ stage, collection, doc: ev.fullDocument });
}

/** What a failed stream handler logs, so one grep finds the change and the cause (#163). */
export function failureContext(ev: ChangeStreamDocument<Document>, err: Error): Record<string, unknown> {
  const collection = "ns" in ev && "coll" in ev.ns ? ev.ns.coll : undefined;
  const doc = ("fullDocument" in ev ? ev.fullDocument : undefined) as { _id?: unknown; changeId?: unknown; threadId?: unknown } | undefined;
  const docId = "documentKey" in ev ? (ev.documentKey as { _id?: unknown })._id : doc?._id;
  return {
    collection,
    docId,
    changeId: collection === COLLECTIONS.vendorChanges ? docId : doc?.changeId,
    ...(doc?.threadId ? { incidentId: doc.threadId } : {}),
    error: err.stack ?? err.message,
  };
}

/** One database-level stream over the watched collections. Close it to stop. */
export function watchStages(db: Db, deps: StreamDeps): ChangeStream {
  const watched = [COLLECTIONS.vendorChanges, COLLECTIONS.stageEvents, COLLECTIONS.incidents, COLLECTIONS.fixes, ...Object.keys(STAGE_BY_COLLECTION)];
  const stream = db.watch(
    [{ $match: { "ns.coll": { $in: watched }, operationType: { $in: ["insert", "update", "replace"] } } }],
    { fullDocument: "updateLookup" },
  );
  stream.on("change", (ev) => {
    route(ev, deps).catch((err: Error) => deps.log?.("error", "stream handler failed", failureContext(ev, err)));
  });
  stream.on("error", (err) => deps.log?.("error", "change stream error", { error: err.message }));
  return stream;
}
