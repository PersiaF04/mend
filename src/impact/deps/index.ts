import type { ImpactHit, Workflow } from "../../core/types.ts";
import { makeDeps, zapierDeps } from "./blueprints.ts";
import { n8nDeps, type N8nDef } from "./n8n.ts";
import type { Dep } from "./types.ts";

export type { Dep } from "./types.ts";

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object";

/**
 * The dependency map of a stored workflow, from its raw platform definition.
 * Never throws: a missing or odd-shaped definition gives no deps, so impact still works.
 */
export function depsOf(wf: Pick<Workflow, "platform" | "definition">): Dep[] {
  const def = wf.definition;
  try {
    if (wf.platform === "n8n" && isObj(def) && Array.isArray(def.nodes)) return n8nDeps(def as unknown as N8nDef);
    if (wf.platform === "make" && isObj(def) && Array.isArray(def.flow)) return makeDeps(def as unknown as Parameters<typeof makeDeps>[0]);
    if (wf.platform === "zapier" && isObj(def) && Array.isArray(def.steps)) return zapierDeps(def as unknown as Parameters<typeof zapierDeps>[0]);
  } catch {
    // fall through: impact falls back to node-level hits
  }
  return [];
}

/**
 * Where in a node a vendor field is read: one hit per expression, so the UI can highlight
 * `$json.subscription` in node "Get invoice". Without a definition, the node and vendor path.
 */
export function hitsFor(deps: Dep[], node: string, fieldPath: string): ImpactHit[] {
  const hits = deps
    .filter((d) => d.nodeName === node && d.fieldPath === fieldPath)
    .map((d) => ({ nodeId: d.nodeId, nodeName: d.nodeName, fieldPath: d.expr }));
  return hits.length ? hits : [{ nodeId: node, nodeName: node, fieldPath }];
}
