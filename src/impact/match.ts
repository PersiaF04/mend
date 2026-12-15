import type { Impact, VendorChange, Workflow, WorkflowNode } from "../core/types.ts";
import { depsOf, hitsFor } from "./deps/index.ts";

/** How likely a node is to break. HTTP and webhook nodes get the raw vendor payload, so they break first. */
export const SEVERITIES = ["high", "medium", "low"] as const satisfies readonly Impact["severity"][];
export type Severity = Impact["severity"];

const RAW_PAYLOAD = /http|webhook|custom_?request|catch_?hook/i;

export function isRawPayloadNode(node: Pick<WorkflowNode, "type">): boolean {
  return RAW_PAYLOAD.test(node.type);
}

/** True when `read` is `changed` itself or a field nested under it. */
export function touches(read: string, changed: string): boolean {
  return read === changed || read.startsWith(`${changed}.`);
}

export function severityOf(node: WorkflowNode, removed: boolean): Severity {
  const raw = isRawPayloadNode(node);
  if (removed && raw) return "high";
  if (removed || raw) return "medium";
  return "low";
}

/** Escaped prefixes for a Mongo `fieldPaths: { $in }` pre-filter, matching each path or anything under it. */
export function fieldPathFilter(change: VendorChange): { vendors: string; fieldPaths: { $in: Array<string | RegExp> } } {
  const paths = [...change.removedFieldPaths, ...change.changedFieldPaths];
  const esc = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { vendors: change.vendor, fieldPaths: { $in: [...paths, ...paths.map((p) => new RegExp(`^${esc(p)}\\.`))] } };
}

/**
 * Every (workflow, node, field path) the change touches, highest risk first.
 * Ids are deterministic, so re-running the analysis upserts rather than duplicates.
 */
export function matchImpacts(change: VendorChange, workflows: Workflow[], now = new Date()): Impact[] {
  const out: Impact[] = [];
  for (const wf of workflows) {
    if (!wf.vendors.includes(change.vendor)) continue;
    const deps = depsOf(wf);
    for (const node of wf.nodes) {
      if (node.vendor && node.vendor !== change.vendor) continue;
      for (const fieldPath of node.fieldPaths) {
        const removed = change.removedFieldPaths.some((p) => touches(fieldPath, p));
        if (!removed && !change.changedFieldPaths.some((p) => touches(fieldPath, p))) continue;
        out.push({
          _id: `imp-${change._id}-${wf._id}-${node.name}-${fieldPath}`,
          changeId: change._id,
          workflowId: wf._id,
          ...(wf.workspaceId && { workspaceId: wf.workspaceId }),
          client: wf.client,
          platform: wf.platform,
          node: node.name,
          fieldPath,
          detectedAt: now,
          severity: severityOf(node, removed),
          hits: hitsFor(deps, node.name, fieldPath),
        });
      }
    }
  }
  const rank = (s: Severity) => SEVERITIES.indexOf(s);
  return out.sort((a, b) => rank(a.severity) - rank(b.severity) || a.workflowId.localeCompare(b.workflowId));
}
