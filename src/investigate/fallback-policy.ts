import { taskFor } from "./tasks.ts";

export type FallbackStage = "attempt" | "fixture" | "error";
export const BUDGET_LADDER: readonly FallbackStage[] = ["attempt", "fixture", "error"];

export type FailureKind = "timeout" | "nonzero-exit" | "unparseable-json" | "spawn" | "unknown";
export const FIXTURE_ELIGIBLE_FAILURES: ReadonlySet<FailureKind> = new Set<FailureKind>([
  "timeout",
  "nonzero-exit",
  "unparseable-json",
]);

export interface FallbackBudget {
  readonly attemptTimeoutMs: number;
  readonly allowFixture: boolean;
}

export const DEFAULT_BUDGET: FallbackBudget = { attemptTimeoutMs: 120_000, allowFixture: true };

const DEFAULT_FIXTURES_DIR = new URL("../../test/investigate/fixtures/", import.meta.url);
export const TASK_FIXTURES: Readonly<Record<string, string>> = {
  "stripe-basil": "stripe-basil.json",
  "hubspot-pipelines-v1": "hubspot-pipelines-v1.json",
};

export interface PolicyOptions {
  readonly budget?: Partial<FallbackBudget>;
  readonly fixturesDir?: URL;
  readonly fixtures?: Readonly<Record<string, string>>;
}

export type FallbackFailReason = "fallback-disabled" | "ineligible-failure" | "no-fixture";

export type FallbackDecision<T> =
  | { readonly action: "use-result"; readonly stage: "attempt"; readonly result: T }
  | { readonly action: "use-fixture"; readonly stage: "fixture"; readonly taskId: string; readonly fixtureUrl: URL; readonly failure: FailureKind; readonly error: Error }
  | { readonly action: "fail"; readonly stage: "error"; readonly taskId: string; readonly failure: FailureKind; readonly error: Error; readonly reason: FallbackFailReason };

export function classifyFailure(err: unknown): FailureKind {
  const e = err as { reason?: string; code?: string | number; killed?: boolean; message?: string } | null;
  if (!e) return "unknown";
  if (e.reason === "timeout") return "timeout";
  if (e.reason === "exit") return "nonzero-exit";
  if (e.reason === "parse") return "unparseable-json";
  if (e.reason === "spawn") return "spawn";
  if (err instanceof SyntaxError) return "unparseable-json";
  const msg = e.message ?? "";
  if (e.killed || /timed?\s*out/i.test(msg)) return "timeout";
  if (typeof e.code === "number" && e.code !== 0) return "nonzero-exit";
  if (/not valid json|unparseable|empty stdout/i.test(msg)) return "unparseable-json";
  if (typeof e.code === "string") return "spawn";
  return "unknown";
}

export function isFixtureEligible(kind: FailureKind): boolean {
  return FIXTURE_ELIGIBLE_FAILURES.has(kind);
}

export function resolveFixture(taskId: string, options: PolicyOptions = {}): URL | undefined {
  const table = options.fixtures ?? TASK_FIXTURES;
  const file = table[taskId];
  if (!file || (!options.fixtures && !taskFor(taskId))) return undefined;
  return new URL(file, options.fixturesDir ?? DEFAULT_FIXTURES_DIR);
}

export function decide<T>(outcome: T | Error, taskId: string, options: PolicyOptions = {}): FallbackDecision<T> {
  if (!(outcome instanceof Error)) {
    return { action: "use-result", stage: "attempt", result: outcome };
  }
  const failure = classifyFailure(outcome);
  const allowFixture = options.budget?.allowFixture ?? DEFAULT_BUDGET.allowFixture;
  if (!allowFixture) return { action: "fail", stage: "error", taskId, failure, error: outcome, reason: "fallback-disabled" };
  if (!isFixtureEligible(failure)) return { action: "fail", stage: "error", taskId, failure, error: outcome, reason: "ineligible-failure" };
  const fixtureUrl = resolveFixture(taskId, options);
  if (!fixtureUrl) return { action: "fail", stage: "error", taskId, failure, error: outcome, reason: "no-fixture" };
  return { action: "use-fixture", stage: "fixture", taskId, fixtureUrl, failure, error: outcome };
}
