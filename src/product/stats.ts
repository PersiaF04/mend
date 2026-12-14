/** Analytics over the 90-day history (#149, #285): the numbers on the dashboard, from Atlas aggregation. */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { SeriesPointSchema, StatsOverviewSchema, type SeriesPoint, type StatsOverview } from "../core/types.ts";
import { dailySeries, incidentTotals, windowDays } from "../history/pipelines.ts";
import { HISTORY, historyCollections } from "../history/seed.ts";
import type { Route } from "../server/routes/product.ts";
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

export const statsRoutes: Route[] = [
  [
    "GET",
    /^\/api\/stats\/overview$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await overview(ctx.db, session.ws, ctx.now()));
    },
  ],
];
