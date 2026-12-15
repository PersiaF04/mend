/**
 * The month report model (#385): what `GET /api/clients/:id/report?month=YYYY-MM` returns.
 * Wraps buildReport, so history added to ReportData (#286) flows through unchanged.
 */
import { z } from "zod";
import type { Client } from "../core/types.ts";
import { buildReport, type ReportData } from "./report.ts";

export const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must be YYYY-MM");
const count = z.number().int().nonnegative();

export const ReportModelSchema = z.object({
  client: z.object({ id: z.string(), name: z.string() }),
  month: MonthSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  stats: z.object({
    workflowsWatched: count,
    runsWatched: count,
    breaksCaughtBefore: count,
    breaksAfter: count,
    silentBreaksCaught: count,
    badRecordsAfterFix: count,
  }),
  fixesProven: z.array(
    z.object({ workflow: z.string(), summary: z.string(), replayed: count, passed: count, approvedBy: z.string(), approvedAt: z.iso.datetime() }),
  ),
  generatedAt: z.iso.datetime(),
});
export type ReportModel = z.infer<typeof ReportModelSchema>;

/** `[from, to)` in UTC for a YYYY-MM month. */
export function monthRange(month: string): { from: Date; to: Date } {
  const [y, m] = MonthSchema.parse(month).split("-").map(Number) as [number, number];
  return { from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 1)) };
}

export const monthOf = (d: Date): string => d.toISOString().slice(0, 7);

/**
 * The report for one client and month. Approvals before the month still count as fixes in
 * place (so a bad record after an older fix shows), but only this month's are listed.
 */
export function buildMonthReport(data: ReportData, client: Pick<Client, "_id" | "name">, month: string, now = new Date()): ReportModel {
  const { from, to } = monthRange(month);
  const within = (d: Date) => d >= from && d < to;
  const r = buildReport(
    {
      ...data,
      runs: data.runs.filter((x) => within(x.startedAt)),
      impacts: data.impacts.filter((x) => within(x.detectedAt)),
      failures: data.failures.filter((x) => within(x.occurredAt)),
      approvals: data.approvals.filter((x) => x.decidedAt < to),
    },
    client.name,
  );
  return ReportModelSchema.parse({
    client: { id: client._id, name: client.name },
    month,
    from: from.toISOString(),
    to: to.toISOString(),
    stats: {
      workflowsWatched: r.workflowsWatched,
      runsWatched: r.runsWatched,
      breaksCaughtBefore: r.breaksCaughtBefore,
      breaksAfter: r.breaksAfter,
      silentBreaksCaught: r.silentBreaksCaught,
      badRecordsAfterFix: r.badRecordsAfterFix,
    },
    fixesProven: r.fixesProven
      .filter((f) => within(f.approvedAt))
      .map(({ workflow, summary, replayed, passed, approvedBy, approvedAt }) => ({ workflow, summary, replayed, passed, approvedBy, approvedAt: approvedAt.toISOString() })),
    generatedAt: now.toISOString(),
  });
}
