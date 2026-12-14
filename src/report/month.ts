/**
 * The month summary an agency sends each client: runs, uptime against the month
 * before, the vendor changes Mend caught and who signed off each fix, and what is
 * coming next. Built from the 90-day history in Atlas, not from the demo runs.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { MonthSummarySchema, ReliabilityIncidentSchema, SeriesPointSchema, type MonthSummary, type ReliabilityIncident, type SeriesPoint, type UpcomingVendorChange, type Workflow } from "../core/types.ts";
import { clientIncidents, dailySeries } from "../history/pipelines.ts";
import { HISTORY, historyCollections } from "../history/seed.ts";
import { calendar } from "../product/upcoming.ts";

const DAY = 86_400_000;

/** [from, to) for "YYYY-MM", clipped to today; the default is the last full month. */
export function monthBounds(now: Date, month?: string): { month: string; from: Date; to: Date; prevFrom: Date } {
  const today = Math.floor(now.getTime() / DAY) * DAY;
  const m = month ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const from = Date.UTC(y, mo - 1, 1);
  return { month: m, from: new Date(from), to: new Date(Math.min(Date.UTC(y, mo, 1), today)), prevFrom: new Date(Date.UTC(y, mo - 2, 1)) };
}

const total = (ps: SeriesPoint[]) => ps.reduce((a, p) => ({ runs: a.runs + p.runs, failed: a.failed + p.failed }), { runs: 0, failed: 0 });
const monthName = (d: Date) => d.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

export function buildMonthSummary(input: {
  client: { _id: string; name: string };
  bounds: ReturnType<typeof monthBounds>;
  days: SeriesPoint[];
  previous: SeriesPoint[];
  incidents: ReliabilityIncident[];
  upcoming: UpcomingVendorChange[];
}): MonthSummary {
  const { client, bounds, days, previous } = input;
  const now = total(days);
  const prev = total(previous);
  const fixes = input.incidents.filter((i) => i.provenAt >= bounds.from && i.provenAt < bounds.to).sort((a, b) => a.provenAt.getTime() - b.provenAt.getTime());
  const caught = fixes.filter((i) => i.caughtBeforeCustomers).length;
  const uptime = now.runs ? 1 - now.failed / now.runs : 1;
  const pct = (x: number) => `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
  const headline =
    `In ${monthName(bounds.from)}, ${now.runs.toLocaleString("en-GB")} runs went through your automations and ${pct(uptime)} succeeded. ` +
    (fixes.length ? `Mend caught ${caught} of ${fixes.length} vendor change${fixes.length === 1 ? "" : "s"} before ${fixes.length === 1 ? "it" : "they"} reached you.` : "No vendor change touched your workflows.");
  return MonthSummarySchema.parse({
    client, month: bounds.month, from: bounds.from, to: bounds.to, headline, runs: now.runs, failed: now.failed, uptime,
    previousUptime: prev.runs ? 1 - prev.failed / prev.runs : null,
    breaksCaughtBeforeCustomers: caught, breaksReachedCustomers: fixes.length - caught, fixes, series: days,
    upcoming: input.upcoming
      .map((u) => ({ vendor: u.vendor, title: u.title, effectiveAt: u.effectiveAt, daysLeft: u.daysLeft, workflows: u.clients.find((c) => c.client === client.name)?.workflows.map((w) => w.name) ?? [] }))
      .filter((u) => u.workflows.length),
  });
}

export async function loadMonthSummary(db: Db, workspaceId: string, client: { _id: string; name: string }, now: Date, month?: string): Promise<MonthSummary> {
  const bounds = monthBounds(now, month);
  const runDaily = db.collection(HISTORY.runDaily);
  const [days, previous, incidents, wfs] = await Promise.all([
    runDaily.aggregate(dailySeries(workspaceId, bounds.from, bounds.to, client.name)).toArray(),
    runDaily.aggregate(dailySeries(workspaceId, bounds.prevFrom, bounds.from, client.name)).toArray(),
    historyCollections(db).incidents.aggregate(clientIncidents(workspaceId, client.name)).toArray(),
    collections(db).workflows.find({ workspaceId, client: client.name }, { projection: { definition: 0, nodes: 0 } }).toArray(),
  ]);
  return buildMonthSummary({
    client, bounds,
    days: days.map((d) => SeriesPointSchema.parse(d)),
    previous: previous.map((d) => SeriesPointSchema.parse(d)),
    incidents: incidents.map((i) => ReliabilityIncidentSchema.parse(i)),
    upcoming: calendar(now, wfs as Workflow[], 90),
  });
}
