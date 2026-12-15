/**
 * Typed API hooks (#456): one per endpoint the pages read, over useApi. Each takes the
 * page's fixture, shown only while loading or when the API is unreachable. Types come
 * from the shared zod schemas in src/core/types.ts.
 */
import type { Approval, AuditEvent, Client, ConnectionView, Failure, Impact, Incident, Proof, VendorChange, Workflow, Workspace } from "@core/types";
import { useApi } from "./useApi.ts";

export interface Me {
  user: { id: string; login: string; demo: boolean };
  workspace: Workspace | null;
  role: string | null;
  workspaces: { _id: string; name: string; slug: string; role?: string }[];
}
export interface AuditPage { events: AuditEvent[]; nextCursor: string | null }

const q = (path: string, params: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `${path}?${s}` : path;
};
const id = (path: string, v: string | undefined) => (v ? `${path}/${encodeURIComponent(v)}` : null);

export const useMe = () => useApi<Me | null>("/api/me", null);
export const useVersion = <T extends { version: string; sha: string }>(fixture: T) => useApi("/api/version", fixture);
export const useWorkflows = (fixture: Workflow[]) => useApi("/api/workflows", fixture);
export interface WatchRun { runId?: string; workflow: string; client: string; platform: string; at: string; outputText: string | null; ok: boolean; seeded?: boolean }
/** /api/watch/summary (#705, lane O): what Mend checked today for this workspace. */
export interface WatchSummary {
  runsCheckedToday: number;
  outputsCheckedToday: number;
  wrongToday: number;
  lastCheckedAt: string;
  recent: WatchRun[];
  healthy: number;
  unknown: number;
  broken: number;
  seeded?: boolean;
  /** #809: each workflow's recent runs, oldest→newest — what RunThread draws. */
  threads?: Record<string, WatchRun[]>;
}
export const useWatchSummary = (fixture: WatchSummary) => useApi("/api/watch/summary", fixture);
export const useImpacts = (fixture: Impact[], changeId?: string) => useApi(q("/api/impacts", { changeId }), fixture);
export const useChange = (changeId: string | undefined, fixture: VendorChange) => useApi(id("/api/changes", changeId), fixture);
export const useFailure = (failureId: string | undefined, fixture: Failure | null) => useApi(id("/api/failures", failureId), fixture);
export const useProof = (proofId: string | undefined, fixture: Proof | null) => useApi(id("/api/proofs", proofId), fixture);
export const useApprovals = (fixture: Approval[]) => useApi("/api/approvals", { approvals: fixture });
export const useIncident = (incidentId: string | undefined, fixture: Incident | null) => useApi(id("/api/incidents", incidentId), fixture);
export const useSearch = (text: string) => useApi<{ results: unknown[] }>(text ? q("/api/search", { q: text }) : null, { results: [] });
export const useClients = (fixture: Client[]) => useApi("/api/clients", fixture);
export const useClient = (clientId: string | undefined, fixture: Client | null) => useApi(id("/api/clients", clientId), fixture);
export const useConnections = <T extends Pick<ConnectionView, "_id"> = ConnectionView>(fixture: T[], clientId?: string) => useApi(q("/api/connections", { clientId }), fixture);
export const useAudit = (fixture: AuditEvent[]) => useApi<AuditPage>("/api/audit", { events: fixture, nextCursor: null });
