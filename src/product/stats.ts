/** Analytics over the 90-day history (#149, #285): the numbers on the dashboard, from Atlas aggregation. */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import {
  ClientReliabilitySchema,
  SeriesPointSchema,
  StatsOverviewSchema,
  UpcomingVendorChangesSchema,
  type ClientReliability,
  type SeriesPoint,
  type StatsOverview,
  type UpcomingVendorChanges,
} from "../core/types.ts";
import { clientIncidents, dailySeries, incidentTotals, windowDays } from "../history/pipelines.ts";
import { daysUntil, upcoming } from "../vendors/deadlines.ts";
import { clientIn } from "./clients.ts";
import { HISTORY, historyCollections } from "../history/seed.ts";
import type { Route } from "./route.ts";
import { sendJson } from "./http.ts";

/** Used for hours saved only when the workspace has no unguarded break to measure a manual fix by. */
const DEFAULT_MANUAL_FIX_MINUTES = 4 * 60;

export async function series(db: Db, workspaceId: string, now: Date, days = 90, client?: string): Promise<SeriesPoint[]> {
  const { from, to } = windowDays(now, days);
  const rows = await db.collection(HISTORY.runDaily).aggregate(dailySeries(workspaceId, from, to, client)).toArray();
  return rows.map((r) => SeriesPointSchema.parse(r));
}

export async function overview(db: Db, workspaceId: string, now: Date): Promise<StatsOverview> {
  const [points, totals, workflowsGuarded] = await Promise.all([
    series(db, workspaceId, now),
    historyCollections(db).incidents.aggregate<{ _id: boolean; count: number; meanMinutes: number }>(incidentTotals(workspaceId)).toArray(),
    collections(db).workflows.countDocuments({ workspaceId }),
  ]);
  const caught = totals.find((t) => t._id === true);
  const missed = totals.find((t) => t._id === false);
  const manual = missed?.meanMinutes ?? DEFAULT_MANUAL_FIX_MINUTES;
  const caughtCount = caught?.count ?? 0;
  const saved = caught ? Math.max(0, caughtCount * (manual - caught.meanMinutes)) / 60 : 0;
  const runs = points.reduce((n, p) => n + p.runs, 0);
  const failed = points.reduce((n, p) => n + p.failed, 0);
  return StatsOverviewSchema.parse({
    workflowsGuarded,
    breaksCaughtBeforeCustomers: caughtCount,
    breaksTotal: caughtCount + (missed?.count ?? 0),
    meanMinutesToProvenFix: caught ? Math.round(caught.meanMinutes) : null,
    hoursSaved: Math.round(saved),
    hoursSavedBasis: `${caughtCount} breaks caught, each proven in about ${Math.round(caught?.meanMinutes ?? 0)} min instead of the ${Math.round(manual / 60)} h a manual fix took${missed ? " here before Mend" : " (industry estimate)"}.`,
    runs90d: runs,
    uptime90d: runs ? 1 - failed / runs : 1,
    series: points,
  });
}

/** One client's 90-day uptime series and recent breaks, from `run_daily` and the history incidents (#285). */
export async function reliability(db: Db, workspaceId: string, clientId: string, client: string, now: Date): Promise<ClientReliability> {
  const { from } = windowDays(now, 90);
  const [points, incidents] = await Promise.all([
    series(db, workspaceId, now, 90, client),
    historyCollections(db).incidents.aggregate(clientIncidents(workspaceId, client, from)).toArray(),
  ]);
  const runs = points.reduce((n, p) => n + p.runs, 0);
  const failed = points.reduce((n, p) => n + p.failed, 0);
  return ClientReliabilitySchema.parse({ clientId, uptime90d: runs ? 1 - failed / runs : 1, runs90d: runs, series: points, incidents });
}

/** Dated vendor deadlines in the next `withinDays`, each with how many of the workspace's workflows use that vendor (#285). */
export async function upcomingChanges(db: Db, workspaceId: string, now: Date, withinDays: number): Promise<UpcomingVendorChanges> {
  const used = await collections(db).workflows.aggregate<{ _id: string; n: number }>([
    { $match: { workspaceId } },
    { $unwind: "$vendors" },
    { $group: { _id: { $toLower: "$vendors" }, n: { $sum: 1 } } },
  ]).toArray();
  const count = new Map(used.map((u) => [u._id, u.n]));
  const changes = upcoming(now, withinDays).map((d) => ({ ...d, daysLeft: daysUntil(d.deadline, now), workflowsUsingVendor: count.get(d.vendor.toLowerCase()) ?? 0 }));
  return UpcomingVendorChangesSchema.parse({ withinDays, changes });
}

export const statsRoutes: Route[] = [
  [
    "GET",
    /^\/api\/stats\/overview$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await overview(ctx.db, session.ws, ctx.now()));
    },
  ],
  [
    "GET",
    /^\/api\/clients\/([\w-]+)\/reliability$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const client = await clientIn(ctx, session.ws, ctx.params[0]!); // 404 for another workspace's client
      sendJson(ctx.res, 200, await reliability(ctx.db, session.ws, client._id, client.name, ctx.now()));
    },
  ],
  [
    "GET",
    /^\/api\/vendors\/upcoming$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const raw = Number(ctx.url.searchParams.get("days") ?? 180);
      const days = Number.isInteger(raw) && raw > 0 ? Math.min(raw, 730) : 180;
      sendJson(ctx.res, 200, await upcomingChanges(ctx.db, session.ws, ctx.now(), days));
    },
  ],
];
