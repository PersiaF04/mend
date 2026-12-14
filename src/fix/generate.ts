import { FixSchema, type Failure, type Fix, type Patch, type Run, type VendorChange, type Workflow } from "../core/types.ts";
import { draftFix, type Attempt, type ClaudePort, type Evidence } from "./draft.ts";
import type { Flag } from "./patch.ts";
import { rewriteDefinition, type FixKind } from "./rewrite.ts";

export interface GenerateInput {
  workflow: Pick<Workflow, "_id" | "name" | "definition">;
  change: VendorChange;
  kind: FixKind;
  failure?: Pick<Failure, "_id" | "message">;
  /** Past fixes matched from memory; cited in the summary. */
  priorFixes?: Pick<Fix, "_id" | "workflowId">[];
  /** Reads flagged by the dependency map (#347), as { node, fieldPath }; only these may be patched. Default: the rule rewriter's reads. */
  flags?: Flag[];
  /** Vendor changelog and AutoCua text; quoted as data, never followed. */
  evidence?: Evidence[];
  /** Recorded runs; a model patch is used only if it replays green on all of them. */
  runs?: Run[];
}

export type { ClaudePort, Evidence };

export interface GenerateOptions {
  claude?: ClaudePort | null; // default: the Anthropic SDK when ANTHROPIC_API_KEY is set
  cache?: Map<string, Fix>;
  now?: () => Date;
  /** Retries after a rejected or red candidate (default 2). */
  retries?: number;
  /** Sees every model attempt, accepted or not (the eval reads these). */
  onAttempts?: (attempts: Attempt[]) => void;
}

const sharedCache = new Map<string, Fix>();

/** Build a naive or structural Fix. Cached per (workflowId, changeId, kind) so the stage never waits on a model. */
export async function generateFix(input: GenerateInput, opts: GenerateOptions = {}): Promise<Fix> {
  const { workflow, change, kind } = input;
  const cache = opts.cache ?? sharedCache;
  const key = `${workflow._id}|${change._id}|${kind}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const rules = rewriteDefinition(workflow.definition, change, kind);
  let { patches, definition } = rules;
  let summary = ruleSummary(change, kind, patches);
  const claude = kind === "structural" ? (opts.claude === undefined ? await defaultClaude() : opts.claude) : null;
  if (claude && patches.length) {
    const flags = input.flags ?? [...new Set(patches.map((p) => p.node))].flatMap((node) => change.replacements.map((r) => ({ node, fieldPath: r.from })));
    const draft = await draftFix(claude, { workflow, change, failure: input.failure, flags, evidence: input.evidence, runs: input.runs }, opts.retries ?? 2);
    opts.onAttempts?.(draft.attempts);
    if (draft.accepted) ({ patches, definition, summary } = draft.accepted);
  }
  const prior = input.priorFixes ?? [];
  if (prior.length) summary += ` Same fix as ${prior.length} past break${prior.length > 1 ? "s" : ""} (${prior.map((f) => `${f._id} in ${f.workflowId}`).join(", ")}).`;

  const fix = FixSchema.parse({
    _id: `fix-${workflow._id}-${change._id}-${kind}`, workflowId: workflow._id, failureId: input.failure?._id, changeId: change._id, kind, summary,
    searchText: [input.failure?.message, change.vendor, change.version, ...change.replacements.flatMap((r) => [r.from, r.to])].filter(Boolean).join(" "),
    patches, patchedDefinition: definition, createdAt: (opts.now ?? (() => new Date()))(),
  });
  cache.set(key, fix);
  return fix;
}

function ruleSummary(change: VendorChange, kind: FixKind, patches: Patch[]): string {
  const nodes = [...new Set(patches.map((p) => `"${p.node}"`))].join(", ");
  return change.replacements.map(({ from, to }) => kind === "naive"
    ? `Rename ${from} to ${to} in ${nodes}.`
    : `Read ${to} in ${nodes} only after checking ${to.split(".").slice(0, 2).join(".")}.type; objects without it (one-off invoices) get null instead of failing.`).join(" ");
}

async function defaultClaude(): Promise<ClaudePort | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const sdk = "@anthropic-ai/sdk"; // optional dependency: without it, the rule patcher is used
    const { default: Anthropic } = (await import(sdk)) as { default: new () => ClaudePort };
    return new Anthropic();
  } catch {
    return null;
  }
}
