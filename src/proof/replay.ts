import { applyMapping, type Mapping } from "./expr.ts";

/** One recorded run: its id and the trigger payload it received. */
export interface RecordedInput {
  runId: string;
  input: unknown;
}

/** What one workflow version did with one recorded input. */
export interface ReplayResult {
  runId: string;
  status: "success" | "error";
  output: Record<string, unknown> | null;
  error: string | null;
}

/** Run a workflow version over recorded inputs in a pure sandbox. Never throws. */
export function replay(mapping: Mapping, runs: readonly RecordedInput[]): ReplayResult[] {
  return runs.map(({ runId, input }) => {
    try {
      return { runId, status: "success", output: applyMapping(mapping, input), error: null };
    } catch (err) {
      return { runId, status: "error", output: null, error: (err as Error).message };
    }
  });
}
