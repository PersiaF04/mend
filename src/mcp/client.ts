/** Injectable Mend HTTP API client for the MCP server. */
export interface MendClient {
  listImpacts(changeId?: string): Promise<unknown>;
  searchFixes(query: string): Promise<unknown>;
  getProof(proofId: string): Promise<unknown>;
  requestApproval(input: { proofId: string; by?: string }): Promise<unknown>;
}

export interface HttpMendClientOptions {
  baseUrl: string;
  token?: string;
  fetch?: typeof fetch;
}

export function createHttpMendClient(opts: HttpMendClientOptions): MendClient {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;
  const req = async (path: string, init: RequestInit = {}): Promise<unknown> => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await doFetch(`${base}${path}`, { ...init, headers });
    const text = await res.text();
    const data: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : res.statusText;
      throw new Error(`Mend API ${res.status}: ${msg}`);
    }
    return data;
  };
  return {
    listImpacts: (changeId) => req(changeId ? `/api/impacts?changeId=${encodeURIComponent(changeId)}` : "/api/impacts"),
    searchFixes: (query) => req(`/api/search?q=${encodeURIComponent(query)}`),
    getProof: (proofId) => req(`/api/proofs/${encodeURIComponent(proofId)}`),
    requestApproval: ({ proofId, by }) => req("/api/approvals", { method: "POST", body: JSON.stringify(by ? { proofId, by } : { proofId }) }),
  };
}
