import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { ProofSchema, type CheckResult, type Fix, type Proof, type Run, type VendorChange } from "../core/types.ts";
import { judge, type Check } from "./checks.ts";
import type { Mapping } from "./expr.ts";
import { replay, type RecordedInput } from "./replay.ts";

type Node = { name: string; parameters?: Record<string, unknown> };
const isExpr = (v: unknown): v is string => typeof v === "string" && v.startsWith("=") && v.includes("{{");

/** Field name -> expression for one n8n node: Set v3.3+ assignments, Set v3 fields, Set v1/v2 values, or any keyed expression. */
export function nodeMapping(node: Node): Mapping {
  const out: Mapping = {};
  const walk = (value: unknown, key: string) => {
    if (isExpr(value)) out[key] = value;
    else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === "object") {
      const o = value as Record<string, unknown>;
      const val = o.value ?? o.stringValue;
      if (typeof o.name === "string" && isExpr(val)) out[o.name] = val;
      else for (const [k, v] of Object.entries(o)) walk(v, k);
    }
  };
  walk(node.parameters, "value");
  return out;
}

/** The node whose expressions read the vendor payload: the named one, else the first with any `$json` read. */
export function extractMapping(definition: unknown, nodeName?: string): { node: string; mapping: Mapping } {
  const nodes = ((definition as { nodes?: Node[] })?.nodes ?? []);
  const node = nodes.find((n) => (nodeName ? n.name === nodeName : Object.values(nodeMapping(n)).some((e) => String(e).includes("$json"))));
  if (!node) throw new Error(`no mapping node${nodeName ? ` "${nodeName}"` : ""} in workflow`);
  return { node: node.name, mapping: nodeMapping(node) };
}

const firstJson = (v: unknown): unknown => {
  const item = Array.isArray(v) ? v[0] : v;
  return item && typeof item === "object" && "json" in item ? (item as { json: unknown }).json : item;
};

/** The item a node received in a recorded run: its own step input, else the trigger's output. */
export function recordedInput(run: Run, node: string): RecordedInput {
  const step = run.steps.find((s) => s.node === node);
  return { runId: run._id, input: firstJson(step?.input ?? run.steps[0]?.output) };
}

/**
 * Default business checks: each field that read a replaced path must be set whenever the
 * payload carries the typed parent the new path lives under (e.g. parent.type === subscription_details).
 */
export function checksFor(original: Mapping, change: VendorChange): Check[] {
  return change.replacements.flatMap(({ from, to }) => {
    const key = from.split(".").at(-1)!;
    const [, parent, type] = to.split(".");
    return Object.entries(original).flatMap(([field, expr]) => {
      const m = new RegExp(String.raw`\$json((?:\??\.[\w$]+)*?)\??\.${key}(?![\w$])`).exec(String(expr));
      if (!m || !parent || !type) return [];
      const base = m[1]!.replace(/\?/g, "").slice(1);
      return [{ kind: "notNullWhen", field, when: { path: [base, parent, "type"].filter(Boolean).join("."), equals: type } } as Check];
    });
  });
}

const checkName = (c: Check) => c.kind === "notNullWhen" ? `${c.field} is set when ${c.when.path} is ${String(c.when.equals)}` : `${c.field} ${c.kind}`;

export interface ProveInput { fix: Pick<Fix, "_id" | "workflowId" | "workspaceId" | "patches" | "patchedDefinition">; original: unknown; change: VendorChange; runs: Run[]; checks?: Check[]; mode?: Proof["mode"]; now?: Date }

/** Replay recorded runs through the patched mapping and judge each with business checks. Pure: no writes. */
export function prove({ fix, original, change, runs, checks, mode = "offline", now = new Date() }: ProveInput): Proof {
  const node = fix.patches[0]?.node;
  const before = extractMapping(original, node);
  const after = extractMapping(fix.patchedDefinition ?? original, before.node);
  const inputs = runs.map((r) => recordedInput(r, before.node));
  const rules = checks ?? checksFor(before.mapping, change);
  const verdicts = judge(replay(after.mapping, inputs), inputs, rules);
  const proofRuns = verdicts.map((v) => {
    const results: CheckResult[] = v.status === "error"
      ? [{ name: "run completes", passed: false, detail: v.error ?? "error" }]
      : rules.map((c) => { const f = v.failures.find((x) => x.check === c); return { name: checkName(c), passed: !f, ...(f && { detail: f.message }) }; });
    return { runId: v.runId, passed: v.verdict === "green", ...(v.error && { error: v.error }), checks: results };
  });
  const passed = proofRuns.filter((r) => r.passed).length;
  const failed = proofRuns.length - passed;
  return ProofSchema.parse({ _id: `proof-${fix._id}-${now.getTime()}`, fixId: fix._id, workflowId: fix.workflowId, ...(fix.workspaceId && { workspaceId: fix.workspaceId }), mode, runs: proofRuns, passed, failed, verdict: failed === 0 ? "green" : "red", createdAt: now });
}

export async function storeProof(db: Db, proof: Proof): Promise<Proof> {
  await collections(db).proofs.insertOne(proof);
  return proof;
}
