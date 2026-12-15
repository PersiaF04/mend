import type { Db } from "mongodb";
import type { N8nAdapter } from "../adapters/types.ts";
import { collections } from "../core/db.ts";
import type { Failure } from "../core/types.ts";
import { toFailure, toRun } from "./normalise.ts";

export interface IngestResult {
  /** Runs stored for the first time; executions already ingested are not counted. */
  newRuns: number;
  /** Failures written or refreshed, newest first. */
  failures: Failure[];
  /** n8n workflow ids Mend doesn't know yet; their executions were skipped (see importN8nWorkflows). */
  unknownWorkflow: string[];
}

/**
 * Pulls failed executions from n8n and stores each as a Run and a Failure, keyed on the
 * execution id, so polling the same execution twice changes nothing. The Workflow must
 * already be in `workflows` (seeded or imported), matched on `{ platform, externalId }`.
 */
export async function ingestN8nFailures(
  n8n: Pick<N8nAdapter, "listExecutions">,
  db: Db,
  /** `workspaceId`: the caller's workspace, when it knows one; the lookup is then scoped to it (#291). */
  opts: { workflowId?: string; limit?: number; workspaceId?: string } = {},
): Promise<IngestResult> {
  const { workflows, runs, failures } = collections(db);
  const result: IngestResult = { newRuns: 0, failures: [], unknownWorkflow: [] };
  const execs = await n8n.listExecutions({ status: "error", limit: opts.limit ?? 20, ...(opts.workflowId ? { workflowId: opts.workflowId } : {}) });
  for (const exec of execs) {
    const wf = await workflows.findOne({ ...(opts.workspaceId && { workspaceId: opts.workspaceId }), platform: "n8n", externalId: exec.workflowId });
    if (!wf) {
      if (!result.unknownWorkflow.includes(exec.workflowId)) result.unknownWorkflow.push(exec.workflowId);
      continue;
    }
    const run = toRun(exec, wf);
    // `runs` is time-series: _id isn't unique and upserts are limited, so insert only when absent.
    if (!(await runs.findOne({ workflowId: run.workflowId, _id: run._id }, { projection: { _id: 1 } }))) {
      await runs.insertOne(run);
      result.newRuns++;
    }
    const failure = toFailure(run, wf);
    if (!failure) continue;
    // $set, not replace: keeps fields other lanes add later (the embedding, changeId).
    const { _id, ...fields } = failure;
    await failures.updateOne({ _id }, { $set: fields }, { upsert: true });
    result.failures.push(failure);
  }
  return result;
}

/** Polls n8n every `intervalMs` until stopped; `onIngest` hears about each batch with new failures. */
export function pollN8nFailures(
  n8n: Pick<N8nAdapter, "listExecutions">,
  db: Db,
  opts: { intervalMs?: number; onIngest?: (r: IngestResult) => void; onError?: (e: unknown) => void } = {},
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    try {
      const r = await ingestN8nFailures(n8n, db);
      if (r.newRuns > 0) opts.onIngest?.(r);
    } catch (e) {
      (opts.onError ?? console.error)(e);
    }
    if (!stopped) timer = setTimeout(tick, opts.intervalMs ?? 15_000);
  };
  void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
