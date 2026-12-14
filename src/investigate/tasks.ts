import { existsSync, readFileSync } from "node:fs";

// Temporary local contract; lane 0's Investigation in src/core/types.ts replaces this once merged.
export interface Investigation {
  _id: string;
  failureId?: string;
  question: string;
  answer: string;
  replacementFieldPath?: string;
  sourceUrl: string;
  via: "autocua" | "recorded";
  foundAt: Date;
}

export interface InvestigationTask {
  readonly id: string;
  readonly task: string;
  readonly seedUrl: string;
  readonly expectedShape: readonly string[];
}

/** Recorded AutoCua result.json shape extended with Mend's structured evidence fields. */
export interface AutoCuaFixture {
  status: "success" | "incomplete" | "error" | "stopped";
  message: string;
  sourceUrl: string;
  replacementFieldPath?: string;
  recordedAt: string;
  taskId?: string;
  task?: string;
  seedUrl?: string;
  standIn?: boolean;
  standInNote?: string;
}

const DEFAULT_FIXTURES_DIR = new URL("../../test/investigate/fixtures/", import.meta.url);

export const INVESTIGATION_TASKS: readonly InvestigationTask[] = [
  {
    id: "stripe-basil",
    task: "find what replaced invoice.subscription in Stripe's Basil changelog",
    seedUrl: "https://docs.stripe.com/changelog",
    expectedShape: ["answer", "replacementFieldPath", "sourceUrl"],
  },
  {
    id: "hubspot-pipelines-v1",
    task: "find what replaces HubSpot's Pipelines v1 API (sunset)",
    seedUrl: "https://developers.hubspot.com/changelog",
    expectedShape: ["answer", "replacementFieldPath", "sourceUrl"],
  },
];

const tasksById = new Map(INVESTIGATION_TASKS.map((entry) => [entry.id, entry]));

export function taskFor(id: string): InvestigationTask | undefined {
  return tasksById.get(id);
}

export function parseRecordedInvestigation(id: string, raw: AutoCuaFixture): Investigation {
  if (raw.status !== "success") throw new Error(`AutoCua run "${id}" failed (${raw.status})`);
  const answer = raw.message?.trim();
  if (!answer) throw new Error(`AutoCua output "${id}" is missing a message`);
  const sourceUrl = new URL(raw.sourceUrl).toString();
  const foundAt = new Date(raw.recordedAt);
  if (Number.isNaN(foundAt.getTime())) throw new Error(`Invalid recordedAt for "${id}"`);
  return {
    _id: `inv-${id}`,
    question: taskFor(id)?.task ?? raw.task ?? id,
    answer,
    ...(raw.replacementFieldPath ? { replacementFieldPath: raw.replacementFieldPath } : {}),
    sourceUrl,
    via: "recorded",
    foundAt,
  };
}

export function fixtureFor(id: string, fixturesDir: URL = DEFAULT_FIXTURES_DIR): Investigation | undefined {
  if (!taskFor(id)) return undefined;
  const fixtureUrl = new URL(`${id}.json`, fixturesDir);
  if (!existsSync(fixtureUrl)) return undefined;
  const raw = JSON.parse(readFileSync(fixtureUrl, "utf8")) as AutoCuaFixture;
  return parseRecordedInvestigation(id, raw);
}
