/**
 * n8n over its REST API (`X-N8N-API-KEY`). `N8N_URL` and `N8N_API_KEY` live only in
 * Persia's `.env`; tests inject `fetch` and answer with recorded JSON from fixtures/n8n.
 */
import type { N8nExecution, N8nWorkflow } from "./types.ts";

export interface N8nRestOptions {
  baseUrl: string; // e.g. https://acme.app.n8n.cloud
  apiKey: string;
  fetch?: typeof fetch;
}

/** n8n's raw execution, as `GET /api/v1/executions?includeData=true` returns it. */
export interface RawExecution {
  id: string | number;
  workflowId: string;
  status?: string;
  finished?: boolean;
  startedAt: string;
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
    workflowId: raw.workflowId,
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

export class N8nRest {
  private readonly base: string;
  private readonly apiKey: string;
  private readonly fetch: typeof fetch;

  constructor(opts: N8nRestOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
    this.fetch = opts.fetch ?? fetch;
  }

  protected async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetch(`${this.base}${path}`, {
      method,
      headers: { "X-N8N-API-KEY": this.apiKey, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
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
}
