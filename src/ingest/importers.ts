import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Db } from "mongodb";
import type { N8nAdapter } from "../adapters/types.ts";
import { collections } from "../core/db.ts";
import type { Workflow } from "../core/types.ts";
import { extractMakeFieldPaths, extractZapierFieldPaths, makeModules, type MakeBlueprint, type Zap } from "./fieldpaths/blueprints.ts";
import type { FieldRead, N8nWorkflowShape } from "./fieldpaths/n8n.ts";
import { fromN8n, toWorkflow } from "./workflow.ts";

/** A recorded Make scenario export: fixtures/make/<scenarioId>.json. */
export interface MakeExport { client: string; scenarioId: string; blueprint: MakeBlueprint & { name: string } }
/** A recorded Zap export: fixtures/zapier/<zapId>.json. */
export interface ZapExport { client: string; zapId: string; zap: Zap & { title: string } }

/** Extractors name steps by module or step id; nodes are named by their label when there is one. */
const renamed = (reads: FieldRead[], names: Map<string, string>) => reads.map((r) => ({ ...r, step: names.get(r.step) ?? r.step }));

export function fromMake({ client, scenarioId, blueprint }: MakeExport): Workflow {
  const modules = makeModules(blueprint.flow);
  const names = new Map(modules.map((m) => [String(m.id), m.label ?? String(m.id)]));
  const nodes = modules.map((m) => ({ name: names.get(String(m.id))!, type: m.module }));
  const meta = { platform: "make" as const, externalId: scenarioId, client, name: blueprint.name };
  return toWorkflow(meta, nodes, renamed(extractMakeFieldPaths(blueprint), names), blueprint);
}

export function fromZapier({ client, zapId, zap }: ZapExport): Workflow {
  const names = new Map(zap.steps.map((s) => [s.id, s.title ?? s.id]));
  const nodes = zap.steps.map((s) => ({ name: names.get(s.id)!, type: `${s.app}.${s.action}` }));
  const meta = { platform: "zapier" as const, externalId: zapId, client, name: zap.title };
  return toWorkflow(meta, nodes, renamed(extractZapierFieldPaths(zap), names), zap);
}

/** Every recorded Make and Zapier export under a fixtures directory, as Workflows. */
export async function loadRecordedWorkflows(dir: string): Promise<Workflow[]> {
  const read = async (sub: string) => {
    const files = (await readdir(join(dir, sub)).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort();
    return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, sub, f), "utf8")) as unknown));
  };
  return [...(await read("make")).map((x) => fromMake(x as MakeExport)), ...(await read("zapier")).map((x) => fromZapier(x as ZapExport))];
}

/**
 * Upserts workflows matched on `{ platform, externalId }`: an existing document (e.g. seeded
 * from fixtures/workflows.json) keeps its `_id` and gains the field paths and the definition.
 */
export async function upsertWorkflows(db: Db, wfs: Workflow[]): Promise<Workflow[]> {
  const { workflows } = collections(db);
  const out: Workflow[] = [];
  for (const wf of wfs) {
    // Two agencies' platform ids can collide, so a workflow that knows its workspace matches only there (#291).
    const existing = await workflows.findOne({ ...(wf.workspaceId && { workspaceId: wf.workspaceId }), platform: wf.platform, externalId: wf.externalId });
    const { _id, ...fields } = { ...wf, _id: existing?._id ?? wf._id, version: existing?.version ?? wf.version };
    await workflows.updateOne({ _id }, { $set: fields }, { upsert: true });
    out.push({ _id, ...fields });
  }
  return out;
}

/** Imports n8n workflows by their n8n id, for workflows Mend doesn't know yet. */
export async function importN8nWorkflows(n8n: Pick<N8nAdapter, "getWorkflow">, db: Db, ids: string[], client: string): Promise<Workflow[]> {
  const defs = await Promise.all([...new Set(ids)].map((id) => n8n.getWorkflow(id)));
  return upsertWorkflows(db, defs.map((d) => fromN8n(d as N8nWorkflowShape & typeof d, client)));
}
