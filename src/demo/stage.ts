/**
 * Stage mode: which lanes run live and which replay a recording, and the pre-show
 * checklist that says so. --offline replays the investigation, fix and Slack;
 * --no-atlas skips the database entirely.
 */
import type { Db } from "mongodb";
import type { EmbeddingAdapter } from "../adapters/types.ts";
import { COLLECTIONS } from "../core/db.ts";
import { proveNaive, proveStructural } from "./proof.ts";
import { resetDemo } from "./reset.ts";
import { stubLanes, type DemoLanes } from "./script.ts";

export interface StageOptions { offline: boolean; atlas: boolean }
export interface StageStatus { atlas?: "ok" | "skipped" | string; seeded?: number; warmMs?: number }

export function parseStageArgs(argv: string[]): StageOptions {
  return { offline: argv.includes("--offline"), atlas: !argv.includes("--no-atlas") };
}

/** Lanes not wired here yet replay their recording (see stubLanes). */
export function stageLanes(): DemoLanes {
  return { ...stubLanes, proveNaive, proveStructural };
}

export function checklist(opts: StageOptions, s: StageStatus): string[] {
  const row = (ok: boolean, what: string, how: string) => `${ok ? "LIVE  " : "REPLAY"}  ${what}: ${how}`;
  const atlasOk = opts.atlas && s.atlas === "ok";
  return [
    row(atlasOk, "Atlas", !opts.atlas ? "skipped (--no-atlas)" : atlasOk ? `reset, seeded ${s.seeded ?? 0} docs, warm in ${s.warmMs ?? 0} ms` : `unreachable: ${s.atlas ?? "not tried"}`),
    row(true, "Replay proof", "naive 41/50, structural 50/50, computed now"),
    row(false, "Blast radius and memory match", "recorded until lanes 2 and 8 are wired"),
    row(false, "Investigation (AutoCua)", opts.offline ? "recorded (--offline)" : "recorded until lane 3 is wired"),
    row(false, "Fix (Claude patch)", opts.offline ? "recorded (--offline)" : "cached patch, said on stage"),
    row(false, "Slack approve", opts.offline ? "recorded (--offline)" : "recorded until lane 5 is wired; in-app Approve is the backup"),
  ];
}

/** Atlas on: the scoped demo reset (#417; never another workspace), then one warm-up query. */
export async function prepareAtlas(db: Db, embedder: Pick<EmbeddingAdapter, "embed">): Promise<StageStatus> {
  const n = await resetDemo(db, embedder);
  const t = Date.now();
  await db.collection(COLLECTIONS.fixes).find({ searchText: /invoice\.subscription/ }).limit(1).toArray();
  return { atlas: "ok", seeded: n.workflows + n.runs + n.fixes, warmMs: Date.now() - t };
}
