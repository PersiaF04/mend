import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { STRIPE_BASIL_TASK, STRIPE_CHANGELOG_URL, parseAutocuaOutput } from "./autocua.ts";
import { AutocuaRawResultSchema, type AutocuaInvestigation, type AutocuaRawResult } from "./types.ts";

export const DEFAULT_REPLAY_DELAY_MS = 1_800;

export interface ReplayStep {
  step: number;
  totalSteps: number;
  url: string;
}

export interface ReplayOptions {
  /** Total simulated stage duration in ms. Pass 0 to skip waiting. */
  delayMs?: number;
  /** Injectable timer for deterministic tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Optional stage progress callback fired as each visited URL is replayed. */
  onStep?: (event: ReplayStep) => void;
}

interface RecordedFixtureEntry {
  fixtureUrl: URL;
  task: string;
  fallbackUrl: string;
}

const RECORDED_RUNS: Readonly<Record<string, RecordedFixtureEntry>> = {
  "stripe-basil": {
    fixtureUrl: new URL("../../test/investigate/fixtures/demo-stripe-basil-run.json", import.meta.url),
    task: STRIPE_BASIL_TASK,
    fallbackUrl: STRIPE_CHANGELOG_URL,
  },
};

export function recordedTaskIds(): string[] {
  return Object.keys(RECORDED_RUNS);
}

export function loadRecordedRun(taskId: string): { raw: AutocuaRawResult; investigation: AutocuaInvestigation } {
  const entry = RECORDED_RUNS[taskId];
  if (!entry) {
    throw new Error(`Unknown recorded investigation task: "${taskId}"`);
  }
  const text = readFileSync(entry.fixtureUrl, "utf8");
  const raw = AutocuaRawResultSchema.parse(JSON.parse(text));
  const investigation = parseAutocuaOutput(text, { task: entry.task, url: entry.fallbackUrl }, { via: "recorded", id: `inv-${taskId}` });
  return { raw, investigation };
}

export async function replay(taskId: string, options: ReplayOptions = {}): Promise<AutocuaInvestigation> {
  const { raw, investigation } = loadRecordedRun(taskId);
  const totalDelayMs = options.delayMs ?? DEFAULT_REPLAY_DELAY_MS;
  if (totalDelayMs < 0 || !Number.isFinite(totalDelayMs)) {
    throw new RangeError(`delayMs must be a non-negative finite number, got ${totalDelayMs}`);
  }

  const sleep = options.sleep ?? (async (ms: number) => { await delay(ms); });
  const urls = raw.url_visited.length > 0 ? raw.url_visited : [investigation.sourceUrl];
  const perStepMs = totalDelayMs > 0 ? Math.round(totalDelayMs / urls.length) : 0;

  for (let i = 0; i < urls.length; i++) {
    options.onStep?.({ step: i + 1, totalSteps: urls.length, url: urls[i]! });
    if (perStepMs > 0) await sleep(perStepMs);
  }

  return investigation;
}
