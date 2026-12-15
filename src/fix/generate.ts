import { FixSchema, type Failure, type Fix, type Patch, type Run, type VendorChange, type Workflow } from "../core/types.ts";
import { timeoutMs } from "../core/timeouts.ts";
import { draftFix, type Evidence } from "./draft.ts";
import type { Flag } from "./patch.ts";
import { rewriteDefinition, type FixKind } from "./rewrite.ts";
import { memoryContext } from "../memory/similar.ts";
import { shapeOnly } from "../memory/shape.ts";

/** The slice of the Anthropic SDK client this module calls; injected so tests never hit the network. */
export interface ClaudePort {
  beta: { messages: { create(body: Record<string, unknown>, options?: { timeout?: number; maxRetries?: number }): Promise<{ stop_reason?: string | null; content: { type: string; text?: string }[] }> } };
}

export interface GenerateInput {
  workflow: Pick<Workflow, "_id" | "name" | "definition">;
  change: VendorChange;
  kind: FixKind;
  failure?: Pick<Failure, "_id" | "message">;
  /** Past fixes matched from memory; sent to Claude (#667) and cited in the summary. */
  priorFixes?: (Pick<Fix, "_id" | "workflowId"> & { summary?: string })[];
  /** For the checked draft (#437): the reads it may patch (default: the rule patch's), quoted evidence, and runs it must replay green on. */
  flags?: Flag[];
  evidence?: Evidence[];
  runs?: Run[];
}

export interface GenerateOptions {
  claude?: ClaudePort | null; // default: the Anthropic SDK when ANTHROPIC_API_KEY is set
  cache?: Map<string, Fix>;
  now?: () => Date;
  /**
   * Draft with `draftFix` (#437): a scoped JSON Patch, proof-checked, retried twice, else the rule patch.
   * Default: `MEND_FIX_DRAFT=1`. Off, the single free-form ask below runs, as on the stage tonight.
   */
  draft?: boolean;
}

const sharedCache = new Map<string, Fix>();
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "patches"],
  properties: {
    summary: { type: "string" },
    patches: { type: "array", items: { type: "object", additionalProperties: false, required: ["node", "before", "after"], properties: { node: { type: "string" }, before: { type: "string" }, after: { type: "string" } } } },
  },
};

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
  const checked = opts.draft ?? process.env.MEND_FIX_DRAFT === "1";
  if (claude && patches.length && checked) {
    const flags = input.flags ?? [...new Set(patches.map((p) => p.node))].flatMap((node) => change.replacements.map((r) => ({ node, fieldPath: r.from })));
    const { accepted } = await draftFix(claude, { workflow, change, flags, ...(input.failure && { failure: input.failure }), ...(input.evidence && { evidence: input.evidence }), ...(input.runs && { runs: input.runs }) })
      .catch(() => ({ accepted: null }));
    if (accepted) ({ patches, definition, summary } = accepted); // accepted: null keeps the rule patch
  } else if (claude && patches.length) {
    const drafted = await askClaude(claude, input, patches).catch(() => null);
    const applied = drafted && applyPatches(workflow.definition, drafted.patches);
    if (drafted && applied) ({ patches, definition, summary } = { patches: drafted.patches, definition: applied, summary: drafted.summary });
  }
  const prior = input.priorFixes ?? [];
  if (prior.length) summary += ` Same fix as ${prior.length} past break${prior.length > 1 ? "s" : ""} (${prior.map((f) => `${f._id} in ${f.workflowId}`).join(", ")}).`;

  const fix = FixSchema.parse({
    _id: `fix-${workflow._id}-${change._id}-${kind}`, workflowId: workflow._id, failureId: input.failure?._id, changeId: change._id, kind, summary,
    // The shape of the break only (#729): the live n8n failure quotes the run's output, so its values become placeholders.
    searchText: shapeOnly([input.failure?.message, change.vendor, change.version, ...change.replacements.flatMap((r) => [r.from, r.to])].filter(Boolean).join(" ")),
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

async function askClaude(claude: ClaudePort, input: GenerateInput, draft: Patch[]): Promise<{ summary: string; patches: Patch[] }> {
  const prompt = [
    `A ${input.change.vendor} API change (${input.change.version}: ${input.change.title}) broke the workflow "${input.workflow.name}".`,
    `Replacements: ${JSON.stringify(input.change.replacements)}. Error: ${input.failure?.message ?? "n/a"}.`,
    `Write a structural fix, not a rename: check the discriminating parent type before reading the new field and yield null when it is absent.`,
    `Patch only these n8n expressions; "before" must be copied exactly. Draft patches: ${JSON.stringify(draft)}.`,
    memoryContext(input.priorFixes ?? []),
    `Return a one-sentence plain-words summary for an agency owner and the patches.`,
  ].filter(Boolean).join("\n");
  const res = await claude.beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: prompt }],
  }, { timeout: timeoutMs("CLAUDE_TIMEOUT_MS"), maxRetries: 1 });
  if (res.stop_reason === "refusal") throw new Error("refused");
  const text = res.content.find((b) => b.type === "text")?.text ?? "";
  return JSON.parse(text) as { summary: string; patches: Patch[] };
}

/** Apply model-written patches to a copy of the definition; null unless every `before` is found in its node. */
export function applyPatches(definition: unknown, patches: Patch[]): unknown | null {
  if (!patches.length) return null;
  const used = new Set<Patch>();
  const walk = (value: unknown, node: string): unknown => {
    if (typeof value === "string") {
      const p = patches.find((x) => x.node === node && x.before === value);
      if (p) used.add(p);
      return p ? p.after : value;
    }
    if (Array.isArray(value)) return value.map((v) => walk(v, node));
    if (value && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      const here = typeof obj.name === "string" && "parameters" in obj ? obj.name : node;
      return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, walk(v, here)]));
    }
    return value;
  };
  const out = walk(definition, "workflow");
  return used.size === patches.length ? out : null;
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
