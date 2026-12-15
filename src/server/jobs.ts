/**
 * Shipped changes as claimed jobs in Atlas (#155). Shipping queues one job per change;
 * whoever runs it first (a change-stream callback locally, waitUntil on Vercel) claims it
 * with one atomic findOneAndUpdate, so a second instance never analyses the change twice.
 * A lease makes a job whose function was killed claimable again.
 */
import type { Db } from "mongodb";
import type { VendorChange } from "../core/types.ts";
import { analyzeChange } from "../impact/analyze.ts";
import type { Logger } from "./log.ts";

export const JOBS = "jobs";
export const LEASE_MS = 60_000;

export interface Job {
  _id: string;
  kind: "impact";
  changeId: string;
  status: "queued" | "running" | "done" | "failed";
  attempts: number;
  queuedAt: Date;
  leaseUntil?: Date;
  finishedAt?: Date;
  error?: string;
}

export const jobId = (changeId: string) => `impact:${changeId}`;

const jobs = (db: Db) => db.collection<Job>(JOBS);
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

/** Queues the change's job. Re-shipping a finished change queues it again; a running one is left alone. */
export async function enqueue(db: Db, changeId: string, now = new Date()): Promise<"queued" | "running"> {
  try {
    await jobs(db).updateOne(
      { _id: jobId(changeId), status: { $ne: "running" } },
      { $set: { kind: "impact", changeId, status: "queued", attempts: 0, queuedAt: now }, $unset: { leaseUntil: "", finishedAt: "", error: "" } },
      { upsert: true },
    );
    return "queued";
  } catch (err) {
    if (isDuplicate(err)) return "running"; // the upsert met a running job with this _id
    throw err;
  }
}

/** Claims the change's job if it is queued, or running on an expired lease. Null when someone else has it. */
export function claim(db: Db, changeId: string, now = new Date()): Promise<Job | null> {
  return jobs(db).findOneAndUpdate(
    { _id: jobId(changeId), $or: [{ status: "queued" }, { status: "running", leaseUntil: { $lt: now } }] },
    { $set: { status: "running", leaseUntil: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
}

/** Claims and runs the change's job once; returns false when it was not ours to run. */
export async function runOnce(db: Db, change: VendorChange, work: (change: VendorChange) => Promise<void>): Promise<boolean> {
  if (!(await claim(db, change._id))) return false;
  try {
    await work(change);
    await jobs(db).updateOne({ _id: jobId(change._id) }, { $set: { status: "done", finishedAt: new Date() }, $unset: { leaseUntil: "" } });
  } catch (err) {
    await jobs(db).updateOne({ _id: jobId(change._id) }, { $set: { status: "failed", finishedAt: new Date(), error: (err as Error).message }, $unset: { leaseUntil: "" } });
    throw err;
  }
  return true;
}

/** Vercel's waitUntil (what @vercel/functions reads): keeps the function alive after the response. Locally the promise just runs. */
export function waitUntil(work: Promise<unknown>): void {
  const ctx = (globalThis as Record<symbol, { get?(): { waitUntil?(p: Promise<unknown>): void } } | undefined>)[Symbol.for("@vercel/request-context")];
  ctx?.get?.()?.waitUntil?.(work);
}

/**
 * onShip on Vercel (no watcher, #88). The impacts are written inside the request, so a
 * GET /api/impacts right after the 202 sees them (deploy-smoke), with or without
 * waitUntil; the incident then runs as the claimed job after the 202. Its re-analysis
 * is idempotent: the same impacts, no new writes.
 */
export function shipOnVercel(db: Db, log: Logger) {
  return async (change: VendorChange, wired: { orchestrator: { onChange(c: VendorChange): Promise<unknown> } }): Promise<void> => {
    await analyzeChange(db, change);
    waitUntil(
      runOnce(db, change, async (c) => void (await wired.orchestrator.onChange(c))).catch((err: Error) =>
        log("error", "shipped change failed", { changeId: change._id, error: err.stack ?? err.message }),
      ),
    );
  };
}
