import { prove } from "../../proof/prove.ts";
import { draftFix, type Attempt, type ClaudePort } from "../draft.ts";
import { flaggedPointers } from "../patch.ts";
import { BREAKS, type Break } from "./breaks.ts";

export interface Score { id: string; title: string; passed: boolean; firstTry: boolean; attempts: Attempt[]; reason?: string }

/** Replays a break's recorded replies in order, as the model would have answered. */
export const recorded = (b: Break): ClaudePort => {
  let i = 0;
  return { beta: { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: b.replies[Math.min(i++, b.replies.length - 1)]! }] }) } } };
};

const leaves = (v: unknown, at = ""): [string, unknown][] => (v && typeof v === "object"
  ? Object.entries(v).flatMap(([k, x]) => leaves(x, `${at}/${k.replace(/~/g, "~0").replace(/\//g, "~1")}`)) : [[at, v]]);

/** A break passes when the model's own patch (not the rule fallback) is accepted, replays green and changed only flagged paths. */
export async function score(b: Break, claude: ClaudePort): Promise<Score> {
  const { attempts, accepted } = await draftFix(claude, { workflow: b.workflow, change: b.change, flags: b.flags, runs: b.runs });
  const base = { id: b.id, title: b.title, attempts, firstTry: attempts[0]?.ok === true };
  if (!accepted) return { ...base, passed: false, firstTry: false, reason: attempts.at(-1)?.error ?? "nothing flagged" };
  const proof = prove({ fix: { _id: b.id, workflowId: b.workflow._id, patches: accepted.patches, patchedDefinition: accepted.definition }, original: b.workflow.definition, change: b.change, runs: b.runs });
  const allowed = new Set(flaggedPointers(b.workflow.definition, b.flags));
  const before = new Map(leaves(b.workflow.definition));
  const stray = leaves(accepted.definition).filter(([p, v]) => before.get(p) !== v && !allowed.has(p)).map(([p]) => p);
  const reason = proof.verdict !== "green" ? `replay ${proof.passed}/${proof.runs.length} green` : stray.length ? `changed ${stray.join(", ")}` : undefined;
  return { ...base, passed: !reason, firstTry: base.firstTry && !reason, ...(reason && { reason }) };
}

export async function evaluate(breaks: Break[] = BREAKS, claudeFor: (b: Break) => ClaudePort = recorded): Promise<Score[]> {
  const out: Score[] = [];
  for (const b of breaks) out.push(await score(b, claudeFor(b)));
  return out;
}

export function table(scores: Score[]): string {
  const pct = (n: number) => `${n}/${scores.length} (${Math.round((100 * n) / scores.length)}%)`;
  return [
    `Pass rate: ${pct(scores.filter((s) => s.passed).length)}; first try: ${pct(scores.filter((s) => s.firstTry).length)}`,
    "", "| Break | Workflow | Attempts | Result |", "|---|---|---|---|",
    ...scores.map((s) => `| ${s.id} | ${s.title} | ${s.attempts.length} | ${s.passed ? "pass" : `fail: ${s.reason}`} |`),
  ].join("\n");
}

if (import.meta.main) {
  const live = process.argv.includes("--live");
  let claudeFor = recorded;
  if (live) {
    const sdk = "@anthropic-ai/sdk";
    const { default: Anthropic } = (await import(sdk)) as { default: new () => ClaudePort };
    const client = new Anthropic();
    claudeFor = () => client;
  }
  const scores = await evaluate(BREAKS, claudeFor);
  console.log(`Fix eval over ${scores.length} breaks (${live ? "live model" : "recorded replies"})\n\n${table(scores)}`);
}
