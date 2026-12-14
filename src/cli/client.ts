export const DEFAULT_MEND_URL = "http://localhost:3000";
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type FixKind = "naive" | "structural";
export interface ClientOptions { baseUrl?: string; token?: string; fetch?: FetchLike; }

export function resolveBaseUrl(env: NodeJS.ProcessEnv = process.env, override?: string): string {
  return (override || env.MEND_URL || DEFAULT_MEND_URL).trim().replace(/\/+$/, "");
}

export interface ReportSummary {
  workflows: number; impacts: number; approvals: number;
  items: { workflows: unknown[]; impacts: unknown[]; approvals: unknown[] };
}

export interface MendClient {
  scan(changeId?: string): Promise<unknown>;
  impacts(changeId?: string): Promise<unknown>;
  prove(workflowId: string, fix?: FixKind): Promise<unknown>;
  approve(proofId: string, by?: string): Promise<unknown>;
  report(changeId?: string): Promise<ReportSummary>;
}

export function createClient(opts: ClientOptions = {}): MendClient {
  const baseUrl = resolveBaseUrl(process.env, opts.baseUrl);
  const fetchFn: FetchLike = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));

  async function request(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await fetchFn(`${baseUrl}${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const text = await res.text();
    let data: unknown = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) {
      const msg = typeof data === "object" && data && "error" in data ? String((data as { error: unknown }).error) : (typeof data === "string" ? data : res.statusText);
      throw new Error(`HTTP ${res.status}: ${msg || "request failed"}`);
    }
    return data;
  }

  const impactPath = (id?: string) => (id ? `/api/impacts?changeId=${encodeURIComponent(id)}` : "/api/impacts");
  return {
    scan: (id) => (id ? request("POST", `/api/changes/${encodeURIComponent(id)}/ship`) : request("GET", "/api/workflows")),
    impacts: (id) => request("GET", impactPath(id)),
    prove: (workflowId, fix = "structural") => request("POST", "/api/proofs", { workflowId, fix }),
    approve: (proofId, by = "cli") => request("POST", "/api/approvals", { proofId, by }),
    async report(id) {
      const [workflows, impacts, approvalsRes] = await Promise.all([
        request("GET", "/api/workflows") as Promise<unknown[]>,
        request("GET", impactPath(id)) as Promise<unknown[]>,
        request("GET", "/api/approvals").catch((e: unknown) => {
          if (e instanceof Error && e.message.startsWith("HTTP 501:")) return { approvals: [] };
          throw e;
        }) as Promise<{ approvals?: unknown[] } | unknown[]>,
      ]);
      const approvals = Array.isArray(approvalsRes) ? approvalsRes : (approvalsRes?.approvals ?? []);
      return { workflows: workflows.length, impacts: impacts.length, approvals: approvals.length, items: { workflows, impacts, approvals } };
    },
  };
}
