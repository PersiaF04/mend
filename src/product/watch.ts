/**
 * GET /api/watch/summary (#705): what Mend checked for the session's workspace (#291), from Atlas.
 * Others check that a run finished; Mend reads the message it sent. So the calm home shows runs and
 * outputs checked today, when Mend last checked, the last runs with the text they actually posted,
 * and each workflow as healthy, unknown (no run in 7 days) or broken. Seeded history says `seeded: true`.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { Run } from "../core/types.ts";
import { leaked } from "../ingest/webhooks/silent.ts";
import { DEMO_WORKSPACE_ID } from "./demo.ts";
import { sendJson } from "./http.ts";
import type { Route } from "./route.ts";

export interface RecentRun { runId: string; workflow: string; client: string; platform: string; at: string; outputText: string | null; ok: boolean; seeded: boolean }
export interface WatchSummary {
  runsCheckedToday: number; outputsCheckedToday: number; wrongToday: number; lastCheckedAt: string | null;
  recent: RecentRun[]; healthy: number; unknown: number; broken: number; seeded: boolean;
  /** #809: each workflow's recent runs, oldest→newest — what the run thread draws. */
  threads: Record<string, RecentRun[]>;
}

/** Each run thread's length; the newest THREAD_CAP per workflow, oldest→newest after mapping. */
const THREAD_CAP = 14;
interface ThreadDoc { runId: string; client: string; platform: string; startedAt: Date; status: Run["status"]; steps: Run["steps"]; outputText?: string; seeded?: boolean }

/** The demo workspace also owns the pipeline's unstamped documents, as in src/server/scope.ts. */
const scope = (ws: string) => (ws === DEMO_WORKSPACE_ID ? { $or: [{ workspaceId: ws }, { workspaceId: { $exists: false } }] } : { workspaceId: ws });
const items = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const lastOutput = (run: Pick<Run, "steps">) => items(run.steps.at(-1)?.output);

/** The message the run posted: the first text-like string its last step output ("Renewal due: Acme Gym · $1,200.00"). */
export function outputText(run: Pick<Run, "steps"> & { outputText?: string }): string | null {
  if (run.outputText) return run.outputText.slice(0, 280);
  for (const item of lastOutput(run)) {
    if (typeof item === "string") return item.slice(0, 280);
    const o = (item ?? {}) as Record<string, unknown>;
    const text = ["text", "message", "content", "body"].map((k) => o[k]).find((v) => typeof v === "string");
    if (text) return (text as string).slice(0, 280);
  }
  return null;
}

/** A run is ok when it succeeded and none of its outputs leaked a missing value (#637); a recorded message is judged by itself. */
export function runOk(run: Pick<Run, "status" | "steps"> & { outputText?: string }): boolean {
  const vals = (o: unknown) => (o && typeof o === "object" ? Object.values(o) : [o]);
  if (run.status !== "success") return false;
  return run.outputText ? !leaked(run.outputText) : !lastOutput(run).some((o) => vals(o).some(leaked));
}

export async function watchSummary(db: Db, ws: string, now: Date): Promise<WatchSummary> {
  const c = collections(db);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const own = scope(ws);
  const runs = c.runs;
  const [todays, recent, perWorkflow, workflows, wrongToday] = await Promise.all([
    runs.find({ ...own, startedAt: { $gte: today, $lte: now } }, { projection: { status: 1, steps: 1 } }).limit(5_000).toArray(),
    runs.find({ ...own, startedAt: { $lte: now } }).sort({ startedAt: -1 }).limit(5).toArray(),
    runs.aggregate<{ _id: string; runs: ThreadDoc[] }>([
      { $match: { ...own, startedAt: { $gte: week, $lte: now } } },
      { $sort: { startedAt: -1 } },
      {
        $group: {
          _id: "$workflowId",
          runs: {
            $push: {
              runId: "$_id", client: "$client", platform: "$platform", startedAt: "$startedAt",
              status: "$status", steps: "$steps", outputText: "$outputText", seeded: "$seeded",
            },
          },
        },
      },
      { $project: { runs: { $slice: ["$runs", THREAD_CAP] } } },
    ]).toArray(),
    c.workflows.find(own, { projection: { name: 1 } }).toArray(),
    c.failures.countDocuments({ ...own, occurredAt: { $gte: today, $lte: now } }),
  ]);
  const names = new Map(workflows.map((w) => [w._id, w.name]));
  const toRecent = (workflowId: string, r: ThreadDoc): RecentRun => ({
    runId: r.runId, workflow: names.get(workflowId) ?? workflowId, client: r.client, platform: r.platform,
    at: r.startedAt.toISOString(), outputText: outputText(r), ok: runOk(r), seeded: r.seeded === true,
  });
  const last = new Map(perWorkflow.map((l) => [l._id, runOk(l.runs[0])]));
  const broken = workflows.filter((w) => last.get(w._id) === false).length;
  const healthy = workflows.filter((w) => last.get(w._id) === true).length;
  return {
    runsCheckedToday: todays.length,
    outputsCheckedToday: todays.reduce((n, r) => n + lastOutput(r).length, 0),
    wrongToday,
    lastCheckedAt: recent[0]?.startedAt.toISOString() ?? null,
    recent: recent.map((r) => ({
      runId: r._id, workflow: names.get(r.workflowId) ?? r.workflowId, client: r.client, platform: r.platform,
      at: r.startedAt.toISOString(), outputText: outputText(r), ok: runOk(r), seeded: r.seeded === true,
    })),
    healthy, unknown: workflows.length - healthy - broken, broken,
    seeded: recent.some((r) => r.seeded === true),
    threads: Object.fromEntries(perWorkflow.map((l) => [l._id, l.runs.map((r) => toRecent(l._id, r)).reverse()])),
  };
}

export const watchRoutes: Route[] = [
  ["GET", /^\/api\/watch\/summary$/, async (ctx) => {
    const { session } = await ctx.auth("viewer");
    sendJson(ctx.res, 200, await watchSummary(ctx.db, session.ws, ctx.now()));
  }],
];
