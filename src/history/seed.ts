/**
 * Writes the 90-day history (./generate.ts) into Atlas. `run_daily` is a time-series
 * collection; time-series collections don't enforce unique `_id`, so the seed checks
 * before inserting (demo sign-in) or clears the workspace's history first (`reset`).
 */
import type { Db } from "mongodb";
import type { Incident, PastChange, RunDay } from "../core/types.ts";
import { productCollections } from "../product/db.ts";
import { generateHistory } from "./generate.ts";

export const HISTORY = { runDaily: "run_daily", pastChanges: "past_changes", incidents: "incidents" } as const;
export const RUN_DAILY_TIMESERIES = { timeField: "day", metaField: "meta", granularity: "hours" } as const;

export function historyCollections(db: Db) {
  return {
    runDaily: db.collection<RunDay>(HISTORY.runDaily),
    pastChanges: db.collection<PastChange>(HISTORY.pastChanges),
    incidents: db.collection<Incident>(HISTORY.incidents),
  };
}

export async function ensureHistoryCollections(db: Db): Promise<void> {
  const have = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  if (!have.has(HISTORY.runDaily)) await db.createCollection(HISTORY.runDaily, { timeseries: RUN_DAILY_TIMESERIES });
  await db.collection(HISTORY.runDaily).createIndex({ "meta.workspaceId": 1, "meta.client": 1, day: 1 });
  await db.collection(HISTORY.incidents).createIndex({ workspaceId: 1, client: 1, detectedAt: -1 });
  await db.collection(HISTORY.pastChanges).createIndex({ workspaceId: 1, effectiveAt: -1 });
}

/** Seeds once per workspace (cheap to call on every demo sign-in); `reset` rewrites it anchored at `now`. */
export async function seedHistory(db: Db, workspaceId: string, now = new Date(), opts: { reset?: boolean } = {}): Promise<{ seeded: boolean; runDays: number }> {
  await ensureHistoryCollections(db);
  const h = historyCollections(db);
  const { members, audit } = productCollections(db);
  if (opts.reset) {
    await Promise.all([
      h.runDaily.deleteMany({ "meta.workspaceId": workspaceId }),
      h.pastChanges.deleteMany({ workspaceId }),
      h.incidents.deleteMany({ workspaceId }),
      audit.deleteMany({ workspaceId, _id: { $regex: /^ev-hist-/ } }), // only the seed's own events
    ]);
  } else if (await h.runDaily.findOne({ "meta.workspaceId": workspaceId }, { projection: { _id: 1 } })) {
    return { seeded: false, runDays: 0 };
  }
  const g = generateHistory(workspaceId, now);
  await h.runDaily.insertMany(g.runDays);
  await h.pastChanges.insertMany(g.changes);
  await h.incidents.insertMany(g.incidents);
  await audit.bulkWrite(g.audit.map((e) => ({ updateOne: { filter: { _id: e._id }, update: { $setOnInsert: e }, upsert: true } })));
  await members.bulkWrite(g.members.map((m) => ({ updateOne: { filter: { workspaceId, userId: m.userId }, update: { $setOnInsert: m }, upsert: true } })));
  return { seeded: true, runDays: g.runDays.length };
}
