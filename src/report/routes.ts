/** The client proof report over HTTP (#385), mounted by the product router. Viewers may read it. */
import type { Db } from "mongodb";
import type { Client } from "../core/types.ts";
import { clientIn } from "../product/clients.ts";
import { HttpError, sendJson } from "../product/http.ts";
import type { Route } from "../server/routes/product.ts";
import { loadReportData } from "./load.ts";
import { buildMonthReport, monthOf, MonthSchema, type ReportModel } from "./model.ts";

/** Reads the client's documents and keeps only workflows owned by `workspaceId`. */
export async function clientReport(db: Db, workspaceId: string, client: Client, month: string, now = new Date()): Promise<ReportModel> {
  const data = await loadReportData(db, client.name);
  data.workflows = data.workflows.filter((w) => w.workspaceId === workspaceId);
  return buildMonthReport(data, client, month, now);
}

export const reportRoutes: Route[] = [
  [
    "GET",
    /^\/api\/clients\/([\w-]+)\/report$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const client = await clientIn(ctx, session.ws, ctx.params[0] ?? "");
      const month = MonthSchema.safeParse(ctx.url.searchParams.get("month") ?? monthOf(ctx.now()));
      if (!month.success) throw new HttpError(400, "invalid_month", "month must be YYYY-MM");
      sendJson(ctx.res, 200, await clientReport(ctx.db, session.ws, client, month.data, ctx.now()));
    },
  ],
];
