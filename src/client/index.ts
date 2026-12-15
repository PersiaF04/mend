import type { DecisionRequest as Decision } from "../agent/ports.ts";
import type {
  Approval, CheckResult, Failure, Fix, Impact, Patch, Platform, Proof, ProofRun, VendorChange, Workflow,
} from "../core/types.ts";
import type { VersionInfo } from "../version.ts";

export type {
  Approval, CheckResult, Decision, Failure, Fix, Impact, Patch, Platform, Proof, ProofRun, VendorChange, VersionInfo, Workflow,
};

/** JSON wire representation of a Zod-parsed document (Date fields serialize as ISO strings). */
export type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends Record<string, unknown>
      ? { [K in keyof T]: Json<T[K]> }
      : T;

export interface HealthResponse { ok: boolean; error?: string }
export interface ShipResponse { id: string }
export interface ProveRequest { workflowId: string; fix: "naive" | "structural" }
export interface ApproveRequest { proofId: string; by?: string }
export interface SearchResponse { results: Json<Fix>[] }
export interface ApprovalsResponse { approvals: Json<Approval>[] }
export interface SecondBreakResponse { failureId: string }

export class MendClientError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown) {
    super(message);
    this.name = "MendClientError";
    this.status = status;
    this.body = body;
  }
}

export interface ClientOptions {
  baseUrl: string;
  token?: string;
  fetch?: typeof globalThis.fetch;
}

export function createClient(opts: ClientOptions) {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const fetchFn = opts.fetch ?? globalThis.fetch;
  const enc = encodeURIComponent;

  async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetchFn(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data: unknown = text ? JSON.parse(text) : undefined;
    if (!res.ok) {
      // The server's errors are { error: code, message } (#858); older bodies carried only `error`.
      const body = (data && typeof data === "object" ? data : {}) as { error?: unknown; message?: unknown };
      const msg = typeof body.message === "string" ? body.message : typeof body.error === "string" ? body.error : `HTTP ${res.status}`;
      throw new MendClientError(res.status, msg, data);
    }
    return data as T;
  }

  return {
    eventsUrl: () => `${base}/api/events`,
    healthz: () => request<HealthResponse>("GET", "/healthz"),
    readyz: () => request<HealthResponse>("GET", "/readyz"),
    version: () => request<VersionInfo>("GET", "/api/version"),
    workflows: () => request<Json<Workflow>[]>("GET", "/api/workflows"),
    impacts: (changeId?: string) =>
      request<Json<Impact>[]>("GET", changeId ? `/api/impacts?changeId=${enc(changeId)}` : "/api/impacts"),
    failure: (id: string) => request<Json<Failure>>("GET", `/api/failures/${enc(id)}`),
    failureMatches: (id: string) => request<SearchResponse>("GET", `/api/failures/${enc(id)}/matches`),
    proof: (id: string) => request<Json<Proof>>("GET", `/api/proofs/${enc(id)}`),
    prove: (input: ProveRequest) => request<Json<Proof>>("POST", "/api/proofs", input),
    shipChange: (change: Partial<Json<VendorChange>>) => request<ShipResponse>("POST", "/api/changes", change),
    shipChangeById: (id: string) => request<ShipResponse>("POST", `/api/changes/${enc(id)}/ship`),
    search: (q: string) => request<SearchResponse>("GET", `/api/search?q=${enc(q)}`),
    approvals: () => request<ApprovalsResponse>("GET", "/api/approvals"),
    approve: (input: ApproveRequest) => request<Json<Approval>>("POST", "/api/approvals", input),
    secondBreak: () => request<SecondBreakResponse>("POST", "/api/demo/second-break"),
    incident: (changeId: string) => request<Record<string, unknown>>("GET", `/api/incidents/${enc(changeId)}`),
    decide: (changeId: string, decision: Decision) =>
      request<Record<string, unknown>>("POST", `/api/incidents/${enc(changeId)}/decision`, decision),
  };
}

export type MendClient = ReturnType<typeof createClient>;
