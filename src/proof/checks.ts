import { readPathSafe, type Cond } from "./expr.ts";
import type { RecordedInput, ReplayResult } from "./replay.ts";

/** A declarative business assertion over what a run wrote. */
export type Check =
  | { kind: "equalsInput"; field: string; path: string }
  | { kind: "notNull"; field: string }
  | { kind: "notNullWhen"; field: string; when: Cond }
  | { kind: "unique"; field: string };

export interface CheckFailure {
  check: Check;
  message: string;
}

/** A replayed run judged by the business checks. */
export interface RunVerdict extends ReplayResult {
  verdict: "green" | "red";
  failures: CheckFailure[];
  /** The run "succeeded" but wrote data a business check rejects: no platform flags this. */
  silentWrongData: boolean;
}

/**
 * A value that is missing, or a string built from one: `'renew-' + undefined` replays as
 * "renew-undefined" and `undefined / 100` as NaN; both would pass a plain null check while the
 * run writes wrong data (#487).
 */
const LEAKED = /(?:^|[^\w$])(?:undefined|null|NaN)(?![\w$])/;
const missing = (value: unknown) =>
  value == null || Number.isNaN(value) || (typeof value === "string" && LEAKED.test(value));
const shown = (value: unknown) => (typeof value === "string" ? JSON.stringify(value) : value == null ? "null" : String(value));

function checkRun(check: Check, output: Record<string, unknown>, input: unknown): string | null {
  const value = output[check.field];
  switch (check.kind) {
    case "equalsInput": {
      const expected = readPathSafe(input, check.path);
      return value === expected ? null : `${check.field} is ${String(value)}, expected ${String(expected)} from ${check.path}`;
    }
    case "notNull":
      return missing(value) ? `${check.field} is ${shown(value)}` : null;
    case "notNullWhen":
      if (readPathSafe(input, check.when.path) !== check.when.equals) return null;
      return missing(value) ? `${check.field} is ${shown(value)} although ${check.when.path} is ${String(check.when.equals)}` : null;
    case "unique":
      return null; // judged across runs below
  }
}

export function judge(results: readonly ReplayResult[], inputs: readonly RecordedInput[], checks: readonly Check[]): RunVerdict[] {
  const inputById = new Map(inputs.map((r) => [r.runId, r.input]));
  const seen = new Map<string, Set<unknown>>();
  return results.map((result) => {
    const failures: CheckFailure[] = [];
    if (result.status === "success" && result.output) {
      for (const check of checks) {
        let message = checkRun(check, result.output, inputById.get(result.runId));
        if (check.kind === "unique") {
          const values = seen.get(check.field) ?? new Set();
          seen.set(check.field, values);
          const value = result.output[check.field];
          if (values.has(value)) message = `duplicate ${check.field} ${String(value)}`;
          values.add(value);
        }
        if (message) failures.push({ check, message });
      }
    }
    const green = result.status === "success" && failures.length === 0;
    return { ...result, verdict: green ? "green" : "red", failures, silentWrongData: result.status === "success" && !green };
  });
}

/** Learn notNull checks from past successful outputs: fields that were never null. */
export function learnChecks(pastOutputs: readonly Record<string, unknown>[]): Check[] {
  if (pastOutputs.length === 0) return [];
  const fields = Object.keys(pastOutputs[0]);
  return fields
    .filter((field) => pastOutputs.every((out) => out[field] != null))
    .map((field) => ({ kind: "notNull", field }));
}
