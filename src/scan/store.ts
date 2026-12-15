/**
 * The scan in Atlas (#357): the `scans` collection, the Mongo-backed ScanRepo, and the
 * per-connection claim that keeps a scan idempotent. Every query is scoped by workspace.
 */
import type { AnyBulkWriteOperation, Db } from "mongodb";
import { collections } from "../core/db.ts";
import { BASIL } from "../core/fixtures-runs.ts";
import { VendorChangeSchema, type Impact, type VendorChange, type Workflow } from "../core/types.ts";
import type { ScanRepo } from "./run.ts";
import { RUNNING, SCANS, scanIdFor, type Scan } from "./types.ts";

export const scans = (db: Db) => db.collection<Scan>(SCANS);

/** A running scan whose last write is older than this is treated as dead and may be restarted. */
export const STALE_MS = 60_000;

export function mongoScanRepo(db: Db, workspaceId: string, now: () => Date = () => new Date()): ScanRepo {
  const { workflows, vendorChanges, impacts } = collections(db);
  return {
    async update(id, patch, stage) {
      const at = now();
      await scans(db).updateOne({ _id: id, workspaceId }, { $set: { ...patch, updatedAt: at }, ...(stage ? { $push: { stages: { ...stage, at } } } : {}) });
    },
    async saveWorkflows(wfs, sample) {
      if (!wfs.length) return;
      // Sample workflows are the seeded demo ones: never overwrite them (an approved fix may have patched one).
      const ops: AnyBulkWriteOperation<Workflow>[] = wfs.map(({ _id, version, ...rest }) =>
        sample
          ? { updateOne: { filter: { _id }, update: { $setOnInsert: { ...rest, version } }, upsert: true } }
          : { updateOne: { filter: { _id, workspaceId }, update: { $set: rest, $setOnInsert: { version } }, upsert: true } },
      );
      await workflows.bulkWrite(ops, { ordered: false });
    },
    async changes() {
      const rows = await vendorChanges.find({}).limit(1000).toArray();
      const known = rows.flatMap((r) => {
        const parsed = VendorChangeSchema.safeParse(r);
        return parsed.success ? [parsed.data] : [];
      });
      return known.length ? known : [BASIL]; // an unseeded database still knows the demo's change
    },
    async saveImpacts(found: Impact[]) {
      if (!found.length) return;
      const ops: AnyBulkWriteOperation<Impact>[] = found.map(({ _id, detectedAt, ...rest }) => ({
        updateOne: { filter: { _id }, update: { $set: rest, $setOnInsert: { detectedAt } }, upsert: true },
      }));
      await impacts.bulkWrite(ops, { ordered: false });
    },
  };
}

export type ScanKey = Pick<Scan, "workspaceId" | "connectionId" | "clientId" | "platform" | "source">;

/**
 * Starts the connection's scan unless one is already running: `started` says whether the
 * caller should run it. Atomic: two concurrent POSTs start it once (the loser hits the
 * unique `_id` and reads the running scan).
 */
export async function claimScan(db: Db, key: ScanKey, at = new Date()): Promise<{ scan: Scan; started: boolean }> {
  const _id = scanIdFor(key.connectionId);
  const fresh: Omit<Scan, "_id"> = {
    ...key, status: "queued", counts: { workflows: 0, changes: 0, impacts: 0, atRisk: 0, review: 0 }, atRisk: [],
    stages: [{ stage: "queued", at, message: "Starting the scan" }], startedAt: at, updatedAt: at,
  };
  const free = { $or: [{ status: { $nin: [...RUNNING] } }, { updatedAt: { $lt: new Date(at.getTime() - STALE_MS) } }] };
  try {
    const scan = await scans(db).findOneAndReplace({ _id, workspaceId: key.workspaceId, ...free }, fresh, { upsert: true, returnDocument: "after" });
    if (scan) return { scan, started: true };
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  const running = await scans(db).findOne({ _id, workspaceId: key.workspaceId });
  if (!running) throw new Error("scan id is taken by another workspace");
  return { scan: running, started: false };
}

export async function getScan(db: Db, workspaceId: string, id: string): Promise<Scan | null> {
  return scans(db).findOne({ _id: id, workspaceId });
}

/** Keeps the scan running after the response on Vercel (the runtime's waitUntil); elsewhere it just runs. */
export function waitUntil(work: Promise<unknown>): void {
  const ctx = (globalThis as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } } | undefined>)[Symbol.for("@vercel/request-context")]?.get?.();
  if (ctx?.waitUntil) ctx.waitUntil(work);
  else void work.catch(() => {});
}
