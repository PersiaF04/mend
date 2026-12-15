/**
 * GET /api/stage/status (#706): what the /stage milestone strip needs to count down honestly.
 * Read from n8n's own API for the live demo workflow: its schedule interval, when it last ran,
 * so when it should run next, and whether the live version (read back, not the PUT's answer)
 * already carries the fix. Cached 5 s per workflow, so a projector polling it costs n8n little.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Db } from "mongodb";
import { N8nRest } from "../adapters/n8n.ts";
import { COLLECTIONS, collections } from "../core/db.ts";
import { STAGE_TIMINGS } from "../obs/stages.ts";
import type { Approval, Investigation, StageInvestigation, StageTimings } from "../core/types.ts";
import { caller } from "./caller.ts";
import { workspaceScope } from "./scope.ts";
import { liveChange } from "./vendor.ts";
import { asApiError } from "./errors.ts";

export interface StageStatus {
  workflowId: string | null;
  active: boolean | null;
  intervalSec: number | null;
  lastExecutionAt: string | null;
  nextRunAt: string | null;
  patchPublished: boolean | null;
  versionId: string | null;
  updatedAt: string | null;
  checkedAt: string;
  error?: string;
  /** First fix (a person approved) vs second (from memory), from server timestamps (#798). */
  stageTimings?: StageTimings;
  /** AutoCua's latest finding for the live change's breaks (#951); null until one is stored. */
  investigation?: StageInvestigation | null;
}

type Node = { type?: string; parameters?: Record<string, unknown> };
const SECONDS: Record<string, [number, string, number]> = {
  seconds: [1, "secondsInterval", 30],
  minutes: [60, "minutesInterval", 5],
  hours: [3600, "hoursInterval", 1],
};

/** The run interval of a Schedule Trigger (seconds/minutes/hours rules) or an Interval node; null for cron, days or anything else. n8n omits default values. */
export function intervalSec(nodes: Node[]): number | null {
  for (const n of nodes) {
    const p = n.parameters ?? {};
    if (n.type === "n8n-nodes-base.interval") {
      const unit = (p.unit as string | undefined) ?? "seconds";
      return (Number(p.interval ?? 1) || 1) * (SECONDS[unit]?.[0] ?? NaN) || null;
    }
    if (n.type !== "n8n-nodes-base.scheduleTrigger") continue;
    const rule = ((p.rule as { interval?: Array<Record<string, unknown>> } | undefined)?.interval ?? [])[0];
    const spec = rule && SECONDS[String(rule.field)];
    return spec ? Number(rule[spec[1]] ?? spec[2]) * spec[0] || null : null;
  }
  return null;
}

/** True once the live nodes read every replacement's new path and no longer read an old one (`.customer_name` in an expression). */
export function patchPublished(nodes: unknown): boolean {
  const live = JSON.stringify(nodes ?? []);
  const leaf = (p: string) => p.replace(/^renewal\./, "");
  return liveChange().replacements!.every(({ from, to }) => live.includes(leaf(to)) && !new RegExp(`\\.${leaf(from).replace(/[.]/g, "\\.")}\\b`).test(live));
}

const CACHE_MS = 5_000;
const cache = new Map<string, { at: number; value: StageStatus }>();

export async function readStatus(n8n: Pick<N8nRest, "getWorkflow" | "lastExecutionAt">, id: string, now = Date.now()): Promise<StageStatus> {
  const hit = cache.get(id);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  const [wf, last] = await Promise.all([n8n.getWorkflow(id), n8n.lastExecutionAt(id)]);
  const w = wf as typeof wf & { active?: boolean; versionId?: string; updatedAt?: string };
  const every = intervalSec(w.nodes as Node[]);
  const value: StageStatus = {
    workflowId: id, active: w.active ?? null, intervalSec: every, lastExecutionAt: last,
    nextRunAt: every && last && w.active !== false ? new Date(Date.parse(last) + every * 1000).toISOString() : null,
    patchPublished: patchPublished(w.nodes), versionId: w.versionId ?? null, updatedAt: w.updatedAt ?? null,
    checkedAt: new Date(now).toISOString(),
  };
  cache.set(id, { at: now, value });
  return value;
}

const empty = (error: string): StageStatus => ({
  workflowId: null, active: null, intervalSec: null, lastExecutionAt: null, nextRunAt: null,
  patchPublished: null, versionId: null, updatedAt: null, checkedAt: new Date().toISOString(), error,
});

/** Handles GET /api/stage/status for a signed-in caller; returns false for every other request. */
type Edges = { startedAt?: Date; endedAt?: Date };
type PersonApproval = { by: string; decidedAt: Date; appliedAt?: Date };
type AutoApplied = { failureId: string; matchedFixId?: string; approvalId?: string; method?: string; queryMs?: number };

/** What stageTimings() read from Atlas, so the shape is testable on fixture docs. */
export interface TimingDocs {
  /** The latest stage incident a person approved: its change id, its stage edges (#538) and the approval. */
  first?: { incidentId: string; stages: Partial<Record<string, Edges>>; approval: PersonApproval } | null;
  /** The next auto-applied break: its autofix event, its failure, and Mend's own approval (appliedAt). */
  second?: { event: AutoApplied; failure: { occurredAt: Date } | null; approval: { appliedAt?: Date } | null } | null;
}

const iso = (d: Date | undefined) => (d ? new Date(d).toISOString() : undefined);
const FUSED = ["rankFusion", "app-rrf"] as const;

/** Builds `stageTimings` from server timestamps only; anything not recorded is left out, never estimated. */
export function buildStageTimings(docs: TimingDocs): StageTimings {
  const out: StageTimings = {};
  const f = docs.first;
  const starts = Object.values(f?.stages ?? {}).map((e) => e?.startedAt && new Date(e.startedAt).getTime()).filter((t): t is number => !!t);
  if (f && starts.length) {
    const verifiedAt = iso(f.approval.appliedAt);
    out.first = { incidentId: f.incidentId, detectedAt: new Date(Math.min(...starts)).toISOString(), ...(verifiedAt && { verifiedAt }), approvedBy: f.approval.by };
  }
  const s = docs.second;
  const method = FUSED.find((m) => m === s?.event.method);
  if (s?.failure?.occurredAt && s.event.matchedFixId && method) {
    const verifiedAt = iso(s.approval?.appliedAt);
    out.second = {
      incidentId: s.event.failureId, detectedAt: iso(s.failure.occurredAt)!, ...(verifiedAt && { verifiedAt }),
      fromMemory: true, fixId: s.event.matchedFixId, method, ...(typeof s.event.queryMs === "number" && { queryMs: s.event.queryMs }),
    };
  }
  return out;
}

/** The closing beat's timings (#798): the latest person-approved stage incident, and the next break fixed from memory. Reuses the caller's db. */
export async function stageTimings(db: Db, ws?: string): Promise<StageTimings> {
  const c = collections(db);
  // Two round trips, not up to 14 (#860): each side joins its incident, timings, failure and approval in one aggregation.
  const [hit] = await c.approvals.aggregate<{ approval: Approval; incident: { _id: string }; timings: { stages?: Partial<Record<string, Edges>> }[] }>([
    { $match: { decision: "approved", channel: { $ne: "auto" }, by: { $ne: "mend" }, ...workspaceScope(ws) } },
    { $sort: { decidedAt: -1 } },
    { $limit: 5 },
    { $lookup: { from: COLLECTIONS.incidents, localField: "proofId", foreignField: "proofId", pipeline: [{ $sort: { at: -1 } }, { $limit: 1 }, { $project: { _id: 1 } }], as: "incident" } },
    { $unwind: "$incident" },
    { $limit: 1 },
    { $lookup: { from: STAGE_TIMINGS, localField: "incident._id", foreignField: "_id", as: "timings" } },
    { $project: { _id: 0, approval: "$$ROOT", incident: 1, timings: 1 } },
  ]).toArray();
  const first: TimingDocs["first"] = hit ? { incidentId: hit.incident._id, stages: hit.timings[0]?.stages ?? {}, approval: hit.approval } : null;
  const after = first?.approval.decidedAt;
  const [event] = await c.autofixEvents.aggregate<AutoApplied & { _id: string; failure: { occurredAt: Date }[]; approval: { appliedAt?: Date }[] }>([
    { $match: { step: "auto-applied", ...(after && { at: { $gt: after } }), ...workspaceScope(ws) } },
    { $sort: { at: after ? 1 : -1 } },
    { $limit: 1 },
    { $lookup: { from: COLLECTIONS.failures, localField: "failureId", foreignField: "_id", pipeline: [{ $project: { occurredAt: 1 } }], as: "failure" } },
    { $lookup: { from: COLLECTIONS.approvals, localField: "approvalId", foreignField: "_id", pipeline: [{ $project: { appliedAt: 1 } }], as: "approval" } },
  ]).toArray();
  const second = event && { event, failure: event.failure[0] ?? null, approval: (event.approvalId && event.approval[0]) || null };
  return buildStageTimings({ first, second });
}

const TIMINGS_MS = 3_000;
const timingsCache = new Map<string, { at: number; value: Promise<StageTimings> }>();
/** stageTimings, shared for 3 s per workspace on this instance (#860): the projector polls /api/stage/status. */
export function cachedStageTimings(db: Db, ws?: string, now = Date.now()): Promise<StageTimings> {
  const key = ws ?? "*";
  const hit = timingsCache.get(key);
  if (hit && now - hit.at < TIMINGS_MS) return hit.value;
  const value = stageTimings(db, ws).catch(() => ({}));
  timingsCache.set(key, { at: now, value });
  return value;
}

/** The projector's shape of a stored Investigation (#951). */
export function toStageInvestigation(inv: Pick<Investigation, "answer" | "sourceUrl" | "quote" | "via" | "foundAt"> | null | undefined): StageInvestigation | null {
  if (!inv) return null;
  return { answer: inv.answer, sourceUrl: inv.sourceUrl, ...(inv.quote && { quote: inv.quote }), via: inv.via, foundAt: new Date(inv.foundAt).toISOString() };
}

/** The newest investigation of the live change's recent failures, in one round trip. Reuses the caller's db. */
export async function latestInvestigation(db: Db, ws?: string, changeId = liveChange()._id): Promise<StageInvestigation | null> {
  const [hit] = await collections(db).failures.aggregate<{ inv: Investigation }>([
    { $match: { changeId, ...workspaceScope(ws) } },
    { $sort: { occurredAt: -1 } },
    { $limit: 50 },
    { $lookup: { from: COLLECTIONS.investigations, localField: "_id", foreignField: "failureId", pipeline: [{ $sort: { foundAt: -1 } }, { $limit: 1 }], as: "inv" } },
    { $unwind: "$inv" },
    { $sort: { "inv.foundAt": -1 } },
    { $limit: 1 },
    { $project: { _id: 0, inv: 1 } },
  ]).toArray();
  return toStageInvestigation(hit?.inv);
}

const invCache = new Map<string, { at: number; value: Promise<StageInvestigation | null> }>();
/** latestInvestigation, shared for 3 s per workspace like the timings: the projector polls. */
export function cachedInvestigation(db: Db, ws?: string, now = Date.now()): Promise<StageInvestigation | null> {
  const key = ws ?? "*";
  const hit = invCache.get(key);
  if (hit && now - hit.at < TIMINGS_MS) return hit.value;
  const value = latestInvestigation(db, ws).catch(() => null);
  invCache.set(key, { at: now, value });
  return value;
}

export function stageRoutes(deps: { db: Db; env?: NodeJS.ProcessEnv; n8n?: Pick<N8nRest, "getWorkflow" | "lastExecutionAt"> }) {
  const env = deps.env ?? process.env;
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://mend");
    if (url.pathname !== "/api/stage/status") return false;
    const reply = (status: number, body: unknown) =>
      void res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(asApiError(status, body)));
    if (req.method !== "GET") return reply(405, { error: "GET only" }), true;
    const who = caller(req, env.MEND_TRIGGER_TOKEN || undefined, env);
    if (!who) return reply(401, { error: "sign in first" }), true;
    const ws = who.kind === "session" ? who.ws : undefined;
    // Every 200 carries stageTimings and investigation, even when n8n is unset or unreachable (#798, #951).
    // The live workflow the vendor reset registered, in the caller's workspace (#291), read alongside the timings.
    const [timings, investigation, wf] = await Promise.all([
      cachedStageTimings(deps.db, ws),
      cachedInvestigation(deps.db, ws),
      collections(deps.db).workflows.findOne({ platform: "n8n", _id: { $regex: "^wf-live-demo-n8n-" }, ...workspaceScope(ws) }, { projection: { externalId: 1 } }),
    ]);
    const send = (status: number, body: StageStatus) => reply(status, { ...body, stageTimings: timings, investigation });
    if (!wf?.externalId) return send(200, empty("no live n8n workflow registered; reset the vendor with n8nWorkflowId")), true;
    const baseUrl = env.N8N_API_URL || env.N8N_URL;
    const n8n = deps.n8n ?? (baseUrl && env.N8N_API_KEY ? new N8nRest({ baseUrl, apiKey: env.N8N_API_KEY }) : undefined);
    if (!n8n) return send(200, { ...empty("N8N_API_URL and N8N_API_KEY are not set"), workflowId: wf.externalId }), true;
    try {
      send(200, await readStatus(n8n, wf.externalId));
    } catch (err) {
      send(200, { ...empty(`n8n unreachable: ${(err as Error).message.slice(0, 120)}`), workflowId: wf.externalId });
    }
    return true;
  };
}
