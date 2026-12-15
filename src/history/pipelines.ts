/**
 * Atlas aggregation pipelines over the 90-day history. Builders return plain arrays,
 * so tests can read them and the routes stay thin.
 */
import type { Document } from "mongodb";

export const DAY_MS = 86_400_000;

/** [from, to): the `days` whole UTC days before today. */
export function windowDays(now: Date, days: number): { from: Date; to: Date } {
  const to = Math.floor(now.getTime() / DAY_MS) * DAY_MS;
  return { from: new Date(to - days * DAY_MS), to: new Date(to) };
}

const ratio = (failed: string, runs: string) => ({ $cond: [{ $gt: [runs, 0] }, { $subtract: [1, { $divide: [failed, runs] }] }, 1] });

/**
 * One point per day over `run_daily`: $densify fills days with no runs (a quiet day is
 * 100% up, not missing), and $setWindowFields adds the 7-day rolling uptime.
 */
export function dailySeries(workspaceId: string, from: Date, to: Date, client?: string): Document[] {
  return [
    { $match: { "meta.workspaceId": workspaceId, ...(client ? { "meta.client": client } : {}), day: { $gte: from, $lt: to } } },
    { $group: { _id: "$day", runs: { $sum: "$runs" }, failed: { $sum: "$failed" } } },
    { $project: { _id: 0, day: "$_id", runs: 1, failed: 1 } },
    { $densify: { field: "day", range: { step: 1, unit: "day", bounds: [from, to] } } },
    { $set: { runs: { $ifNull: ["$runs", 0] }, failed: { $ifNull: ["$failed", 0] } } },
    {
      $setWindowFields: {
        sortBy: { day: 1 },
        output: { runs7: { $sum: "$runs", window: { documents: [-6, 0] } }, failed7: { $sum: "$failed", window: { documents: [-6, 0] } } },
      },
    },
    { $project: { day: 1, runs: 1, failed: 1, uptime: ratio("$failed", "$runs"), uptime7d: ratio("$failed7", "$runs7") } },
  ];
}

/** Incidents split by whether Mend caught them before a customer saw a failure, with mean hours to a proven fix. */
export function incidentTotals(workspaceId: string): Document[] {
  return [
    { $match: { workspaceId } },
    {
      $group: {
        _id: "$caughtBeforeCustomers",
        count: { $sum: 1 },
        meanMinutes: { $avg: { $dateDiff: { startDate: "$detectedAt", endDate: "$provenAt", unit: "minute" } } },
      },
    },
  ];
}

/** One client's breaks, newest first, with the vendor change's title and the workflow's name joined in. */
export function clientIncidents(workspaceId: string, client: string, from: Date, limit = 20): Document[] {
  return [
    { $match: { workspaceId, client, detectedAt: { $gte: from } } },
    { $sort: { detectedAt: -1 } },
    { $limit: limit },
    { $lookup: { from: "past_changes", localField: "changeId", foreignField: "_id", as: "change" } },
    { $lookup: { from: "workflows", localField: "workflowId", foreignField: "_id", as: "wf" } },
    {
      $project: {
        _id: 0,
        vendor: { $ifNull: [{ $first: "$change.vendor" }, "unknown"] },
        change: { $ifNull: [{ $first: "$change.title" }, "$changeId"] },
        workflow: { $ifNull: [{ $first: "$wf.name" }, "$workflowId"] },
        platform: 1,
        detectedAt: 1,
        minutesToProvenFix: { $max: [0, { $dateDiff: { startDate: "$detectedAt", endDate: "$provenAt", unit: "minute" } }] },
        caughtBeforeCustomers: 1,
        failedRuns: 1,
        fixedBy: 1,
        approvedBy: 1,
      },
    },
  ];
}
