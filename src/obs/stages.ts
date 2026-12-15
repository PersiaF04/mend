/**
 * Pipeline stage timings per incident (#538): ingest → impact → investigate → match →
 * fix → proof → approve. Each stage's start and end land in Atlas (`stage_timings`, one
 * doc per change) with $min/$max, so any instance can record and the UI can say
 * "proven in 41s". The current change rides an AsyncLocalStorage context, so the agent's
 * ports need no extra argument.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Db } from "mongodb";
import type { AgentPorts } from "../agent/ports.ts";

export const STAGES = ["ingest", "impact", "investigate", "match", "fix", "proof", "approve"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_TIMINGS = "stage_timings";

interface StageDoc {
  _id: string;
  stages?: Partial<Record<Stage, { startedAt?: Date; endedAt?: Date }>>;
}

export interface StageTiming {
  stage: Stage;
  startedAt: string;
  endedAt?: string;
  ms?: number;
}
export interface StageTimings {
  stages: StageTiming[];
  /** From the first stage's start to the proof's end: "proven in 41s". */
  provenInMs?: number;
  /** From the first stage's start to the last recorded end. */
  totalMs?: number;
}

const current = new AsyncLocalStorage<{ db: Db; changeId: string }>();

/** Runs `fn` with `changeId` as the incident every stage inside it is recorded against. */
export const inIncident = <T>(db: Db, changeId: string, fn: () => Promise<T>): Promise<T> => current.run({ db, changeId }, fn);

/** Records one edge of a stage; best effort, never throws. */
export async function markStage(db: Db, changeId: string, stage: Stage, edge: "start" | "end", at = new Date()): Promise<void> {
  const field = `stages.${stage}.${edge === "start" ? "startedAt" : "endedAt"}`;
  try {
    await db.collection<StageDoc>(STAGE_TIMINGS).updateOne({ _id: changeId }, edge === "start" ? { $min: { [field]: at } } : { $max: { [field]: at } }, { upsert: true });
  } catch {
    /* timings must never break the pipeline */
  }
}

/** Records an edge without waiting: a timing write is never on the pipeline's critical path. */
const mark = (db: Db, changeId: string, stage: Stage, edge: "start" | "end") => void markStage(db, changeId, stage, edge);

/** The ingest that opened this incident: the request that stored the first bad run. */
export async function recordIngest(db: Db, changeId: string, ingest: { startedAt: Date; endedAt: Date }): Promise<void> {
  await db.collection<StageDoc>(STAGE_TIMINGS).updateOne({ _id: changeId }, { $set: { "stages.ingest": ingest } }, { upsert: true }).catch(() => {});
}

/** A new incident: forget a previous run's timings (the stage vendor and the storyline reuse change ids), keeping an ingest from the last 5 minutes. */
export async function startIncidentTimings(db: Db, changeId: string, now = new Date()): Promise<void> {
  try {
    const col = db.collection<StageDoc>(STAGE_TIMINGS);
    const ingest = (await col.findOne({ _id: changeId }))?.stages?.ingest;
    const fresh = ingest?.endedAt && now.getTime() - ingest.endedAt.getTime() < 5 * 60_000;
    await col.replaceOne({ _id: changeId }, { stages: fresh ? { ingest } : {} }, { upsert: true });
  } catch {
    /* timings must never break the pipeline */
  }
}

/** Times `fn` as `stage` of the current incident (or of `changeId`); outside one it just runs. */
export async function timeStage<T>(stage: Stage, fn: () => Promise<T>, changeId?: string, db?: Db): Promise<T> {
  const ctx = current.getStore();
  const id = changeId ?? ctx?.changeId;
  const d = db ?? ctx?.db;
  if (!id || !d) return fn();
  mark(d, id, stage, "start");
  const out = await fn();
  mark(d, id, stage, "end");
  return out;
}

/** The agent's ports with investigate, match, fix and proof timed; approve runs from the green proof to the decision. */
export function timedPorts(inner: AgentPorts): AgentPorts {
  return {
    ...inner,
    investigate: (changeId, impacts) => timeStage("investigate", () => inner.investigate(changeId, impacts)),
    similar: (investigation) => timeStage("match", () => inner.similar(investigation)),
    fix: (investigation, matches, impacts) => timeStage("fix", () => inner.fix(investigation, matches, impacts)),
    async prove(fix) {
      const proof = await timeStage("proof", () => inner.prove(fix));
      const ctx = current.getStore();
      if (ctx) mark(ctx.db, ctx.changeId, "approve", "start");
      return proof;
    },
    async decide(fix, proof, decision) {
      const applied = await inner.decide(fix, proof, decision);
      const ctx = current.getStore();
      if (ctx) mark(ctx.db, ctx.changeId, "approve", "end");
      return applied;
    },
  };
}

/** The incident API's `stageTimings`, in pipeline order; empty when nothing was recorded. */
export async function readStageTimings(db: Db, changeId: string): Promise<StageTimings> {
  const doc = await db.collection<StageDoc>(STAGE_TIMINGS).findOne({ _id: changeId });
  const stages: StageTiming[] = [];
  for (const stage of STAGES) {
    const s = doc?.stages?.[stage];
    if (!s?.startedAt) continue;
    const ended = s.endedAt && s.endedAt >= s.startedAt ? s.endedAt : undefined;
    stages.push({ stage, startedAt: s.startedAt.toISOString(), ...(ended && { endedAt: ended.toISOString(), ms: ended.getTime() - s.startedAt.getTime() }) });
  }
  if (!stages.length) return { stages };
  const first = Math.min(...stages.map((s) => Date.parse(s.startedAt)));
  const proof = stages.find((s) => s.stage === "proof")?.endedAt;
  const ends = stages.flatMap((s) => (s.endedAt ? [Date.parse(s.endedAt)] : []));
  return { stages, ...(proof && { provenInMs: Date.parse(proof) - first }), ...(ends.length && { totalMs: Math.max(...ends) - first }) };
}
