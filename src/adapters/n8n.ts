/**
 * n8n over its REST API (`X-N8N-API-KEY`). `N8N_URL` and `N8N_API_KEY` live only in
 * Persia's `.env`; tests inject `fetch` and answer with recorded JSON from fixtures/n8n.
 */
import { timeoutMs } from "../core/timeouts.ts";
import type { N8nAdapter, N8nExecution, N8nWorkflow } from "./types.ts";

export interface N8nRestOptions {
  baseUrl: string; // e.g. https://acme.app.n8n.cloud
  apiKey: string;
  fetch?: typeof fetch;
  /** Waits between polls for a run to finish; tests pass a no-op. */
  wait?: (ms: number) => Promise<void>;
  /** Abort each request after this long (default `N8N_TIMEOUT_MS`, 15 s). */
  timeoutMs?: number;
}

/** Recorded node output in n8n's own shape, as `POST /workflows/{id}/run` takes it. */
export type RunData = NonNullable<NonNullable<RawExecution["data"]>["resultData"]>["runData"];

/** n8n's raw execution, as `GET /api/v1/executions?includeData=true` returns it. */
export interface RawExecution {
  id: string | number;
  workflowId: string;
  status?: string;
  finished?: boolean;
  startedAt: string;
  stoppedAt?: string | null;
  data?: {
    resultData?: {
      runData?: Record<string, Array<{ data?: { main?: Array<Array<{ json: unknown }> | null> }; error?: { message: string } }>>;
      error?: { message: string; node?: { name: string } };
      lastNodeExecuted?: string;
    };
  };
}

/** Flattens n8n's runData to the items each node output on its last run, across all branches. */
export function toExecution(raw: RawExecution): N8nExecution {
  const result = raw.data?.resultData ?? {};
  const runData: Record<string, unknown[]> = {};
  for (const [node, runs] of Object.entries(result.runData ?? {})) {
    const last = runs.at(-1);
    runData[node] = (last?.data?.main ?? []).flatMap((branch) => (branch ?? []).map((item) => item.json));
  }
  const failed = raw.status ? raw.status === "error" || raw.status === "crashed" : raw.finished === false;
  const exec: N8nExecution = {
    id: String(raw.id),
    workflowId: String(raw.workflowId), // never an object in a Mongo filter (#390)
    status: failed ? "error" : "success",
    startedAt: raw.startedAt,
    runData,
  };
  if (result.error) {
    const node = result.error.node?.name ?? result.lastNodeExecuted ?? "";
    exec.error = { node, message: result.error.message };
  }
  return exec;
}

export class N8nRest implements N8nAdapter {
  private readonly base: string;
  private readonly apiKey: string;
  private readonly fetch: typeof fetch;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(opts: N8nRestOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.fetch = opts.fetch ?? fetch;
    this.wait = opts.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.timeoutMs = opts.timeoutMs ?? timeoutMs("N8N_TIMEOUT_MS");
  }

  protected async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetch(`${this.base}${path}`, {
      method,
      headers: { "X-N8N-API-KEY": this.apiKey, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`n8n ${method} ${path} failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  }

  /** Follows `nextCursor` until n8n has no more pages. */
  private async page<T>(path: string, params: Record<string, string>, max = Infinity): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | null | undefined;
    do {
      const q = new URLSearchParams({ ...params, ...(cursor ? { cursor } : {}) });
      const res = await this.call<{ data: T[]; nextCursor?: string | null }>("GET", `${path}?${q}`);
      out.push(...res.data);
      cursor = res.nextCursor;
    } while (cursor && out.length < max);
    return out.slice(0, max);
  }

  listWorkflows(): Promise<N8nWorkflow[]> {
    return this.page<N8nWorkflow>("/api/v1/workflows", { limit: "250" });
  }

  getWorkflow(id: string): Promise<N8nWorkflow> {
    return this.call<N8nWorkflow>("GET", `/api/v1/workflows/${encodeURIComponent(id)}`);
  }

  /** Executions with their node data (`includeData=true`), newest first; failed ones by default. */
  async listExecutions(opts: { workflowId?: string; status?: N8nExecution["status"]; limit?: number } = {}): Promise<N8nExecution[]> {
    const limit = opts.limit ?? 50;
    const params: Record<string, string> = { includeData: "true", status: opts.status ?? "error", limit: String(limit) };
    if (opts.workflowId) params.workflowId = opts.workflowId;
    return (await this.page<RawExecution>("/api/v1/executions", params, limit)).map(toExecution);
  }

  /** When the workflow's newest execution (any status, running included) started, or null if it never ran. */
  async lastExecutionAt(workflowId: string): Promise<string | null> {
    const q = new URLSearchParams({ workflowId, limit: "1" });
    return (await this.call<{ data: RawExecution[] }>("GET", `/api/v1/executions?${q}`)).data[0]?.startedAt ?? null;
  }

  /** Saves a patched workflow. n8n's public API rejects read-only fields, so only these go. */
  updateWorkflow(id: string, wf: N8nWorkflow): Promise<N8nWorkflow> {
    const { name, nodes, connections } = wf;
    const settings = (wf as { settings?: unknown }).settings ?? {};
    return this.call<N8nWorkflow>("PUT", `/api/v1/workflows/${encodeURIComponent(id)}`, { name, nodes, connections, settings });
  }

  /**
   * Re-runs only the changed nodes from recorded data: n8n's partial execution
   * (`POST /rest/workflows/{id}/run` with `runData` and `dirtyNodeNames`). Point this
   * adapter at a disposable instance; it never runs with customer credentials.
   */
  async runPartial(wf: N8nWorkflow, runData: RunData, dirtyNodeNames: string[], destinationNode?: string): Promise<N8nExecution> {
    const body = { workflowData: wf, runData, dirtyNodeNames, ...(destinationNode ? { destinationNode } : {}) };
    return this.runAndWait(wf.id, body);
  }

  /** Runs the whole workflow with each node's output pinned (items given as plain JSON). */
  runWithPinnedData(wf: N8nWorkflow, pinData: Record<string, unknown[]>): Promise<N8nExecution> {
    const pinned = Object.fromEntries(Object.entries(pinData).map(([node, items]) => [node, items.map((json) => ({ json }))]));
    return this.runAndWait(wf.id, { workflowData: { ...wf, pinData: pinned } });
  }

  private async runAndWait(id: string, body: unknown): Promise<N8nExecution> {
    const started = await this.call<{ data: { executionId: string } }>("POST", `/rest/workflows/${encodeURIComponent(id)}/run`, body);
    const execId = started.data.executionId;
    for (let attempt = 0; attempt < 60; attempt++) {
      const raw = await this.call<RawExecution>("GET", `/api/v1/executions/${execId}?includeData=true`);
      if (raw.status ? !["new", "running", "waiting"].includes(raw.status) : Boolean(raw.stoppedAt)) return toExecution(raw);
      await this.wait(500);
    }
    throw new Error(`n8n execution ${execId} did not finish`);
  }
}
