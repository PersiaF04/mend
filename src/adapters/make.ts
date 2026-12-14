/**
 * Make.com over its REST API v2 (`Authorization: Token <apiToken>`).
 * Credentials live only in env; tests inject `fetch` and answer with recorded JSON.
 */
import type { MakeBlueprint } from "../ingest/fieldpaths/blueprints.ts";

export interface MakeRestOptions {
  baseUrl: string; // e.g. https://eu1.make.com
  apiToken: string;
  teamId?: number | string;
  fetch?: typeof fetch;
}

export interface MakeScenario { id: string; name: string; active: boolean; teamId?: string }

export interface MakeExecution {
  id: string;
  scenarioId: string;
  status: "success" | "error";
  startedAt: string; // ISO
  error?: { module?: string; message: string };
}

export interface MakeAdapter {
  listScenarios(opts?: { teamId?: number | string; limit?: number }): Promise<MakeScenario[]>;
  getScenario(id: string): Promise<MakeScenario>;
  getBlueprint(scenarioId: string): Promise<MakeBlueprint>;
  updateBlueprint(scenarioId: string, blueprint: MakeBlueprint): Promise<MakeScenario>;
  listExecutions(scenarioId: string, opts?: { status?: MakeExecution["status"]; limit?: number }): Promise<MakeExecution[]>;
}

export interface RawMakeScenario { id: number | string; name: string; isEnabled?: boolean; islinked?: boolean; teamId?: number | string }

export interface RawMakeLog {
  id?: string | number;
  imtId?: string;
  status: number | string; // Make v2: 1=success, 2=warning, 3=error
  timestamp: string | number;
  detail?: { error?: { message: string; name?: string; moduleId?: number | string } };
}

export function toScenario(raw: RawMakeScenario): MakeScenario {
  return {
    id: String(raw.id),
    name: raw.name,
    active: Boolean(raw.isEnabled ?? raw.islinked),
    ...(raw.teamId !== undefined ? { teamId: String(raw.teamId) } : {}),
  };
}

export function toExecution(scenarioId: string, raw: RawMakeLog): MakeExecution {
  const failed = raw.status === 3 || raw.status === "error";
  const startedAt = typeof raw.timestamp === "number" ? new Date(raw.timestamp).toISOString() : raw.timestamp;
  const err = raw.detail?.error;
  const exec: MakeExecution = { id: String(raw.imtId ?? raw.id ?? ""), scenarioId, status: failed ? "error" : "success", startedAt };
  if (err) exec.error = { ...(err.moduleId !== undefined ? { module: String(err.moduleId) } : {}), message: err.message };
  return exec;
}

export class MakeRest implements MakeAdapter {
  private readonly base: string;
  private readonly apiToken: string;
  private readonly teamId?: string;
  private readonly fetch: typeof fetch;

  constructor(opts: MakeRestOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, "");
    this.apiToken = opts.apiToken;
    this.teamId = opts.teamId !== undefined ? String(opts.teamId) : undefined;
    this.fetch = opts.fetch ?? fetch;
  }

  protected async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetch(`${this.base}${path}`, {
      method,
      headers: { Authorization: `Token ${this.apiToken}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`make ${method} ${path} failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  }

  private async page<T>(path: string, key: string, params: Record<string, string>, max = Infinity, pageSize = 50): Promise<T[]> {
    const out: T[] = [];
    for (let offset = 0; out.length < max; offset += pageSize) {
      const limit = Math.min(pageSize, max - out.length);
      const q = new URLSearchParams({ ...params, "pg[limit]": String(limit), "pg[offset]": String(offset) });
      const items = (await this.call<Record<string, T[] | undefined>>("GET", `${path}?${q}`))[key] ?? [];
      out.push(...items);
      if (items.length < limit) break;
    }
    return out.slice(0, max);
  }

  async listScenarios(opts: { teamId?: number | string; limit?: number } = {}): Promise<MakeScenario[]> {
    const teamId = opts.teamId !== undefined ? String(opts.teamId) : this.teamId;
    const raw = await this.page<RawMakeScenario>("/api/v2/scenarios", "scenarios", teamId ? { teamId } : {}, opts.limit ?? Infinity);
    return raw.map(toScenario);
  }

  async getScenario(id: string): Promise<MakeScenario> {
    return toScenario((await this.call<{ scenario: RawMakeScenario }>("GET", `/api/v2/scenarios/${encodeURIComponent(id)}`)).scenario);
  }

  async getBlueprint(scenarioId: string): Promise<MakeBlueprint> {
    return (await this.call<{ response: { blueprint: MakeBlueprint } }>("GET", `/api/v2/scenarios/${encodeURIComponent(scenarioId)}/blueprint`)).response.blueprint;
  }

  async updateBlueprint(scenarioId: string, blueprint: MakeBlueprint): Promise<MakeScenario> {
    const res = await this.call<{ scenario: RawMakeScenario }>("PATCH", `/api/v2/scenarios/${encodeURIComponent(scenarioId)}`, { blueprint: JSON.stringify(blueprint) });
    return toScenario(res.scenario);
  }

  async listExecutions(scenarioId: string, opts: { status?: MakeExecution["status"]; limit?: number } = {}): Promise<MakeExecution[]> {
    const limit = opts.limit ?? 50;
    const raw = await this.page<RawMakeLog>(`/api/v2/scenarios/${encodeURIComponent(scenarioId)}/logs`, "scenarioLogs", {}, opts.status ? Infinity : limit);
    const execs = raw.map((r) => toExecution(scenarioId, r));
    return (opts.status ? execs.filter((e) => e.status === opts.status) : execs).slice(0, limit);
  }
}
