/**
 * Zapier Workflow/Partner REST v2 adapter (`https://api.zapier.com`, OAuth2 Bearer) + export/import fallback.
 * Verified against docs.zapier.com (Partner API 2026.11.0): REST supports GET /v2/zaps, GET /v2/zap-runs (`zap:runs`),
 * POST /v2/zaps (`zap:write`), POST /v2/zaps/{id}/enable|disable (`zap:pause`); no in-place PUT/PATCH or dry-run replay.
 */
export const ZAPIER_CAPABILITIES = {
  listZaps: "api", listRuns: "api", createZap: "api", toggleZap: "api",
  updateZap: "export-import", dryRunReplay: "unsupported",
} as const;

export interface ZapierStep {
  id?: string; title?: string | null; app?: string; action: string;
  authentication?: string | null; inputs?: Record<string, unknown> | null; alias?: string | null;
}
export interface ZapierWorkflow {
  id: string; numericId?: string; title: string; enabled: boolean; updatedAt?: string;
  lastSuccessfulRunAt?: string | null; editorUrl?: string; steps: ZapierStep[]; source: "api" | "export";
}
export interface ZapierRun {
  id: string; zapId: string; title: string; status: "success" | "error" | "halted" | "other";
  rawStatus: string; startedAt: string; endedAt?: string; dataIn?: string; dataOut?: string; stepStatuses: string[];
}
export interface ZapierExportBundle {
  format: "mend-zapier-export/v1"; zapId: string; client?: string; title: string;
  editorUrl?: string; applyMode: "manual-import" | "create-and-disable"; steps: ZapierStep[]; note: string;
}
export interface ZapierRestOptions { accessToken: string; baseUrl?: string; fetch?: typeof fetch }

interface RawPage<T> { links?: { next?: string | null }; data: T[] }
type RawAction = string | { id?: string; key?: string; app?: string | { slug?: string; id?: string } };
interface RawZap {
  id: string; title: string; is_enabled?: boolean; updated_at?: string;
  last_successful_run_date?: string | null; links?: { html_editor?: string };
  steps: Array<Omit<ZapierStep, "app" | "action"> & { action: RawAction }>;
}
interface RawZapRun {
  id: string; zap_id: string | number; zap_title?: string; status: string;
  start_time: string; end_time?: string; data_in?: string; data_out?: string; steps?: Array<{ status: string }>;
}

const numericZapId = (id: string, editorUrl?: string): string | undefined =>
  /^\d+$/.test(id) ? id : editorUrl?.match(/\/editor\/(\d+)/)?.[1];

const normaliseStep = (s: RawZap["steps"][number], i: number): ZapierStep => {
  const expanded = typeof s.action === "object" && s.action !== null ? s.action : null;
  const action = expanded ? String(expanded.id ?? expanded.key ?? "") : String(s.action);
  const app = expanded?.app ? (typeof expanded.app === "string" ? expanded.app : (expanded.app.slug ?? expanded.app.id)) : undefined;
  return { ...s, id: s.id ? String(s.id) : String(i + 1), action, ...(app ? { app } : {}) };
};

const toWorkflow = (raw: RawZap, source: "api" | "export"): ZapierWorkflow => ({
  id: String(raw.id), numericId: numericZapId(String(raw.id), raw.links?.html_editor),
  title: raw.title, enabled: Boolean(raw.is_enabled), updatedAt: raw.updated_at,
  lastSuccessfulRunAt: raw.last_successful_run_date, editorUrl: raw.links?.html_editor,
  steps: raw.steps.map(normaliseStep), source,
});

const toRun = (raw: RawZapRun): ZapierRun => ({
  id: raw.id, zapId: String(raw.zap_id), title: raw.zap_title ?? "", rawStatus: raw.status,
  status: raw.status === "success" ? "success" : raw.status === "error" || raw.status === "error_handled" ? "error"
    : raw.status === "halted" || raw.status === "held" ? "halted" : "other",
  startedAt: raw.start_time, endedAt: raw.end_time, dataIn: raw.data_in, dataOut: raw.data_out,
  stepStatuses: (raw.steps ?? []).map((s) => s.status),
});

export class ZapierRest {
  private readonly base: string;
  private readonly token: string;
  private readonly fetch: typeof fetch;
  constructor(opts: ZapierRestOptions) {
    this.base = (opts.baseUrl ?? "https://api.zapier.com").replace(/\/+$/, "");
    this.token = opts.accessToken;
    this.fetch = opts.fetch ?? fetch;
  }
  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetch(`${this.base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`zapier ${method} ${path} failed: ${res.status} ${await res.text()}`);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }
  private async page<T>(path: string, params: Record<string, string>, max = Infinity): Promise<T[]> {
    const out: T[] = [];
    for (let offset = Number(params.offset ?? 0); out.length < max; ) {
      const raw = await this.call<RawPage<T> | Array<RawPage<T>>>("GET", `${path}?${new URLSearchParams({ ...params, offset: String(offset) })}`);
      const page = Array.isArray(raw) ? raw[0] : raw;
      if (!page?.data?.length) break;
      out.push(...page.data);
      if (!page.links?.next) break;
      offset += page.data.length;
    }
    return out.slice(0, max);
  }
  async listZaps(opts: { expand?: string; includeShared?: boolean; limit?: number; offset?: number } = {}): Promise<ZapierWorkflow[]> {
    const params: Record<string, string> = { limit: String(opts.limit ?? 50), ...(opts.expand && { expand: opts.expand }), ...(opts.includeShared && { include_shared: "true" }), ...(opts.offset && { offset: String(opts.offset) }) };
    return (await this.page<RawZap>("/v2/zaps", params, opts.limit ?? Infinity)).map((z) => toWorkflow(z, "api"));
  }
  async listRuns(opts: { zapId?: string; statuses?: string[]; fromDate?: string; toDate?: string; search?: string; limit?: number } = {}): Promise<ZapierRun[]> {
    if (opts.zapId && !/^\d+$/.test(opts.zapId))
      throw new Error(`zapier GET /v2/zap-runs requires a numeric zap_id (got "${opts.zapId}"); pass workflow.numericId`);
    const limit = opts.limit ?? 50;
    const params: Record<string, string> = { limit: String(limit), ...(opts.zapId && { zap_id: opts.zapId }), ...(opts.statuses?.length && { statuses: opts.statuses.join(",") }), ...(opts.fromDate && { from_date: opts.fromDate }), ...(opts.toDate && { to_date: opts.toDate }), ...(opts.search && { search: opts.search }) };
    return (await this.page<RawZapRun>("/v2/zap-runs", params, limit)).map(toRun);
  }
  async createZap(title: string, steps: ZapierStep[]): Promise<ZapierWorkflow> {
    const body = { data: { title, steps: steps.map(({ action, authentication = null, inputs = {}, alias = null }) => ({ action, authentication, inputs, alias })) } };
    return toWorkflow(await this.call<RawZap>("POST", "/v2/zaps", body), "api");
  }
  setZapEnabled(id: string, enabled: boolean): Promise<void> {
    return this.call<void>("POST", `/v2/zaps/${encodeURIComponent(id)}/${enabled ? "enable" : "disable"}`);
  }
  /** API workaround for missing PUT/PATCH /v2/zaps/{id}: create replacement, then disable old (best-effort rollback on failure). */
  async replaceZap(oldId: string, patched: Pick<ZapierWorkflow, "title" | "steps">): Promise<{ created: ZapierWorkflow; disabledId: string }> {
    const created = await this.createZap(patched.title, patched.steps);
    try {
      await this.setZapEnabled(oldId, false);
    } catch (err) {
      await this.setZapEnabled(created.id, false).catch(() => {});
      throw new Error(`replaceZap created ${created.id} but failed to disable ${oldId}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return { created, disabledId: oldId };
  }
}

/** Imports a Mend fixture (`fixtures/zapier/*.json`), a `ZapierExportBundle`, or a raw `/v2/zaps` object. */
export function importZapExport(raw: unknown): ZapierWorkflow {
  if (!raw || typeof raw !== "object") throw new Error("invalid Zapier export: expected object");
  const obj = raw as Record<string, unknown>;
  if (obj.format === "mend-zapier-export/v1" && typeof obj.zapId === "string" && Array.isArray(obj.steps))
    return { id: obj.zapId, title: String(obj.title ?? ""), enabled: false, editorUrl: typeof obj.editorUrl === "string" ? obj.editorUrl : undefined, steps: obj.steps as ZapierStep[], source: "export" };
  if (typeof obj.zapId === "string" && obj.zap && typeof obj.zap === "object") {
    const zap = obj.zap as { title?: string; steps?: Array<{ id: string; title?: string; app: string; action: string; params?: Record<string, unknown> }> };
    if (!Array.isArray(zap.steps)) throw new Error("invalid Zapier export: missing zap.steps");
    return { id: obj.zapId, title: zap.title ?? "", enabled: false, steps: zap.steps.map((s) => ({ id: s.id, title: s.title, app: s.app, action: s.action, inputs: s.params ?? {} })), source: "export" };
  }
  if (typeof obj.id === "string" && Array.isArray(obj.steps)) return toWorkflow(obj as unknown as RawZap, "export");
  throw new Error("invalid Zapier export: unrecognised shape");
}

/** Exports a patched Zap as a portable bundle when in-place REST update is unavailable. */
export const exportPatchedZap = (wf: ZapierWorkflow, opts: { client?: string; note?: string } = {}): ZapierExportBundle => ({
  format: "mend-zapier-export/v1", zapId: wf.id, ...(opts.client && { client: opts.client }),
  title: wf.title, ...(wf.editorUrl && { editorUrl: wf.editorUrl }), applyMode: "manual-import", steps: wf.steps,
  note: opts.note ?? "Zapier REST API has no in-place PUT/PATCH /v2/zaps/{id}; apply in Zapier Editor or use replaceZap().",
});

/** Converts a `ZapierWorkflow` into Mend's `ZapExport` fixture shape for field-path ingest. */
export const toZapExport = (wf: ZapierWorkflow, client: string) => ({
  client, zapId: wf.id,
  zap: { title: wf.title, steps: wf.steps.map((s, i) => ({ id: s.id ?? String(i + 1), title: s.title ?? undefined, app: s.app ?? s.action.split(":")[0] ?? "zapier", action: s.action, params: s.inputs ?? {} })) },
});
