/**
 * Agent ports for changes outside the recorded Stripe Basil world (#637): the live stage's
 * demo vendor, or any change recorded in Atlas. They investigate from the change's own replacements,
 * write the fix against the workflow's stored definition, and prove it on the workflow's recorded
 * runs reshaped to the new API. Basil changes keep the recorded demo ports.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { Run, VendorChange } from "../core/types.ts";
import { generateFix } from "../fix/generate.ts";
import type { Check } from "../proof/checks.ts";
import { extractMapping, prove } from "../proof/prove.ts";
import type { AgentPorts } from "./ports.ts";

const rel = (path: string) => path.split(".").slice(1); // "renewal.customer_name" -> ["customer_name"]

/** A recorded payload as the new API sends it: each replaced top-level field moved to its new path. */
export function reshape<T>(value: T, change: Pick<VendorChange, "replacements">): T {
  if (Array.isArray(value)) return value.map((v) => reshape(v, change)) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  const out = { ...(value as Record<string, unknown>) };
  for (const { from, to } of change.replacements) {
    const [key, ...deeper] = rel(from);
    const target = rel(to);
    if (!key || deeper.length || !(key in out) || !target.length) continue;
    const moved = out[key];
    delete out[key];
    let cur = out;
    for (const k of target.slice(0, -1)) cur = cur[k] = cur[k] && typeof cur[k] === "object" ? { ...(cur[k] as object) } : {};
    cur[target.at(-1)!] = moved;
  }
  return out as T;
}

export function livePorts(db: Db, demo: AgentPorts, isDemoChange: (changeId: string) => boolean): AgentPorts {
  const c = collections(db);
  const changeOf = async (id: string) => {
    const change = await c.vendorChanges.findOne({ _id: id });
    if (!change) throw new Error(`unknown vendor change ${id}`);
    return change;
  };
  const workflowOf = async (id: string) => {
    const wf = await c.workflows.findOne({ _id: id });
    if (!wf?.definition) throw new Error(`workflow ${id} has no definition to patch`);
    return wf;
  };
  return {
    ...demo,
    async investigate(changeId, impacts) {
      if (isDemoChange(changeId)) return demo.investigate(changeId, impacts);
      const change = await changeOf(changeId);
      const r = change.replacements[0];
      return {
        _id: `inv-${changeId}`, question: `Where did ${change.removedFieldPaths.join(", ")} go in ${change.vendor} ${change.version}?`,
        answer: r ? `${r.from} now lives at ${r.to}.${r.note ? ` ${r.note}` : ""}` : change.title,
        ...(r && { replacementFieldPath: r.to }), sourceUrl: change.sourceUrl, quote: change.title, via: "recorded", foundAt: new Date(),
      };
    },
    async fix(investigation, matches, impacts) {
      const hit = impacts[0];
      if (!hit || isDemoChange(hit.changeId)) return demo.fix(investigation, matches, impacts);
      const failure = await c.failures.findOne({ workflowId: hit.workflowId, changeId: hit.changeId }, { sort: { occurredAt: -1 } });
      const workflow = await workflowOf(hit.workflowId);
      const fix = await generateFix({ workflow, change: await changeOf(hit.changeId), kind: "structural", priorFixes: matches, ...(failure && { failure }) });
      // The workflow's workspace, so its proof, approval and memory entry are scoped too (#291).
      return workflow.workspaceId && !fix.workspaceId ? { ...fix, workspaceId: workflow.workspaceId } : fix;
    },
    async prove(fix) {
      if (!fix.changeId || isDemoChange(fix.changeId)) return demo.prove(fix);
      const [wf, change] = [await workflowOf(fix.workflowId), await changeOf(fix.changeId)];
      const runs: Run[] = (await c.runs.find({ workflowId: wf._id, status: "success" }).sort({ startedAt: -1 }).limit(50).toArray()).map((r) => ({ ...r, steps: r.steps.map((s) => ({ ...s, input: reshape(s.input, change) })) }));
      // Every field the patched node writes must come out whole: no null, no "undefined" in the text.
      const checks: Check[] = Object.keys(extractMapping(wf.definition, fix.patches[0]?.node).mapping).map((field) => ({ kind: "notNull", field }));
      return prove({ fix, original: wf.definition, change, runs, checks });
    },
  };
}
