import type { Platform, Workflow, WorkflowNode } from "../core/types.ts";
import type { FieldRead } from "./fieldpaths/n8n.ts";
import { extractN8nFieldPaths, type N8nWorkflowShape } from "./fieldpaths/n8n.ts";

/** Where a workflow lives and whose it is; everything else comes from its definition. */
export interface WorkflowMeta {
  platform: Platform;
  externalId: string;
  client: string;
  name: string;
  version?: number;
  _id?: string;
}

const uniq = (xs: string[]) => [...new Set(xs)].sort();

/** `Acme Gym` → `acme-gym`. */
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Puts the extractor's reads onto the contract: each node gets the paths it reads and
 * the vendor they come from, and the workflow gets the unions for impact lookups.
 */
export function toWorkflow(
  meta: WorkflowMeta,
  nodes: Array<{ name: string; type: string }>,
  reads: FieldRead[],
  definition?: unknown,
): Workflow {
  const mapped: WorkflowNode[] = nodes.map(({ name, type }) => {
    const mine = reads.filter((r) => r.step === name);
    const node: WorkflowNode = { name, type, fieldPaths: uniq(mine.map((r) => r.path)) };
    if (mine[0]) node.vendor = mine[0].vendor;
    return node;
  });
  return {
    _id: meta._id ?? `wf-${slug(meta.client)}-${meta.platform}-${meta.externalId}`,
    platform: meta.platform,
    externalId: meta.externalId,
    client: meta.client,
    name: meta.name,
    version: meta.version ?? 1,
    vendors: uniq(reads.map((r) => r.vendor)),
    fieldPaths: uniq(reads.map((r) => r.path)),
    nodes: mapped,
    ...(definition === undefined ? {} : { definition }),
  };
}

/** An n8n workflow export (or API response) as a Mend `Workflow`. */
export function fromN8n(def: N8nWorkflowShape & { id: string; name: string }, client: string, version?: number): Workflow {
  const meta: WorkflowMeta = { platform: "n8n", externalId: def.id, client, name: def.name };
  if (version !== undefined) meta.version = version;
  return toWorkflow(meta, def.nodes, extractN8nFieldPaths(def), def);
}
