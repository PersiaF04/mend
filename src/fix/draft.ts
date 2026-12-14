import type { Failure, Patch, Run, VendorChange, Workflow } from "../core/types.ts";
import { timeoutMs } from "../core/timeouts.ts";
import { prove, recordedInput } from "../proof/prove.ts";
import { applyModelFix, flaggedPointers, modelFixJsonSchema, type Flag } from "./patch.ts";
import { fence, UNTRUSTED_RULE } from "./untrusted.ts";

/** The slice of the Anthropic SDK client this module calls; injected so tests never hit the network. */
export interface ClaudePort {
  beta: { messages: { create(body: Record<string, unknown>, options?: { timeout?: number; maxRetries?: number }): Promise<{ stop_reason?: string | null; content: { type: string; text?: string }[] }> } };
}

/** Text from outside Mend (a vendor changelog, an AutoCua answer): quoted as data, never followed. */
export interface Evidence { label: string; text: string; source?: string }

export interface DraftInput {
  workflow: Pick<Workflow, "_id" | "name" | "definition">;
  change: VendorChange;
  failure?: Pick<Failure, "_id" | "message">;
  /** The only reads the model may patch (the w3-02 dependency map); defaults to the rule rewriter's reads. */
  flags: Flag[];
  evidence?: Evidence[];
  /** Recorded runs; when given, every candidate must replay green. */
  runs?: Run[];
}

export interface Attempt { ok: boolean; error?: string }
export interface Draft { accepted: { summary: string; patches: Patch[]; definition: unknown } | null; attempts: Attempt[] }

const SYSTEM = [
  "You fix automation workflows broken by a vendor API change. Reply only with the JSON patch the schema allows.",
  "Write a structural fix, not a rename: check the discriminating parent type before reading the new field, and yield null when it is absent.",
  "Replace only the JSON Pointers listed under 'Paths you may replace'. Any other path rejects the whole patch.",
  UNTRUSTED_RULE,
].join("\n");

/** Ask for a patch; validate it with zod, the flagged scope and a replay; retry up to `retries` times with the failure attached. */
export async function draftFix(claude: ClaudePort, input: DraftInput, retries = 2): Promise<Draft> {
  const { workflow, change } = input;
  const allowed = flaggedPointers(workflow.definition, input.flags);
  const attempts: Attempt[] = [];
  if (!allowed.length) return { accepted: null, attempts };
  let feedback = "";
  for (let i = 0; i <= retries; i++) {
    const raw = await ask(claude, prompt(input, allowed, feedback)).catch((e: Error) => e);
    const out = raw instanceof Error ? { ok: false as const, error: `no usable reply: ${raw.message}` } : applyModelFix(workflow.definition, raw, allowed);
    const missed = out.ok ? allowed.filter((p) => at(out.definition, p) === at(workflow.definition, p)) : [];
    const error = !out.ok ? out.error : missed.length ? `${missed.join(", ")} still read${missed.length > 1 ? "" : "s"} the removed field; patch every listed path` : null;
    if (error || !out.ok) { attempts.push({ ok: false, error: error! }); feedback = `Your last patch was rejected: ${error}`; continue; }
    const red = input.runs?.length ? failingRun(input, out.patches, out.definition) : null;
    if (red) { attempts.push({ ok: false, error: red.error }); feedback = red.feedback; continue; }
    attempts.push({ ok: true });
    return { accepted: { summary: (raw as { summary: string }).summary, patches: out.patches, definition: out.definition }, attempts };
  }
  return { accepted: null, attempts };
}

function failingRun(input: DraftInput, patches: Patch[], definition: unknown): { error: string; feedback: string } | null {
  const proof = prove({ fix: { _id: "candidate", workflowId: input.workflow._id, patches, patchedDefinition: definition }, original: input.workflow.definition, change: input.change, runs: input.runs! });
  const bad = proof.runs.find((r) => !r.passed);
  if (!bad) return null;
  const why = bad.error ?? bad.checks.filter((c) => !c.passed).map((c) => `${c.name}: ${c.detail ?? "failed"}`).join("; ");
  const run = input.runs!.find((r) => r._id === bad.runId)!;
  const seen = JSON.stringify(recordedInput(run, patches[0]!.node).input, null, 1);
  return { error: `replay red on ${bad.runId}: ${why}`, feedback: `Your last patch replayed red on recorded run ${bad.runId} (${why}). The node received:\n${fence("recorded run input", seen)}` };
}

const at = (doc: unknown, ptr: string) => ptr.slice(1).split("/").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k.replace(/~1/g, "/").replace(/~0/g, "~")], doc);

function prompt(input: DraftInput, allowed: string[], feedback: string): string {
  const { workflow, change, failure } = input;
  return [
    `Vendor: ${change.vendor} ${change.version}. Field moves (from Mend's vendor record): ${JSON.stringify(change.replacements.map(({ from, to }) => ({ from, to })))}.`,
    fence("change title", change.title, change.sourceUrl),
    failure ? fence("run error", failure.message) : "",
    ...(input.evidence ?? []).map((e) => fence(e.label, e.text, e.source)),
    `Paths you may replace in "${workflow.name}", with their current values:`,
    ...allowed.map((p) => `- ${p}: ${JSON.stringify(at(workflow.definition, p))}`),
    feedback,
    "Return a one-sentence plain-words summary for an agency owner and the patch.",
  ].filter(Boolean).join("\n\n");
}

async function ask(claude: ClaudePort, content: string): Promise<unknown> {
  const res = await claude.beta.messages.create({
    model: "claude-opus-5-5", max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: modelFixJsonSchema } },
    messages: [{ role: "user", content }],
  }, { timeout: timeoutMs("CLAUDE_TIMEOUT_MS"), maxRetries: 1 });
  if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") throw new Error(res.stop_reason);
  const text = res.content.find((b) => b.type === "text")?.text ?? "";
  try { return JSON.parse(text); } catch { return text; } // free text fails the zod schema with a reason
}
