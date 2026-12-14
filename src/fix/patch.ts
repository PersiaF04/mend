import { z } from "zod";
import type { Patch } from "../core/types.ts";

/** One RFC 6902 op. Only `replace` of an existing string: the model edits expressions, never the graph. */
export const PatchOpSchema = z.strictObject({ op: z.literal("replace"), path: z.string().min(2), value: z.string() });
export type PatchOp = z.infer<typeof PatchOpSchema>;

/** What the model must return. Free text fails `parse` and is never applied. */
export const ModelFixSchema = z.strictObject({ summary: z.string().min(1).max(500), patch: z.array(PatchOpSchema).min(1).max(20) });
export type ModelFix = z.infer<typeof ModelFixSchema>;

const UNSUPPORTED = new Set(["$schema", "minLength", "maxLength", "minItems", "maxItems"]);
const strip = (v: unknown): unknown => Array.isArray(v) ? v.map(strip)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !UNSUPPORTED.has(k)).map(([k, x]) => [k, strip(x)])) : v;

/** The same schema as JSON Schema for the API's structured output, minus the length limits it rejects (zod still enforces them). */
export const modelFixJsonSchema = strip(z.toJSONSchema(ModelFixSchema)) as Record<string, unknown>;

/** A flagged read from the dependency map (#347): this node reads this vendor field. */
export interface Flag { node: string; fieldPath: string }

const enc = (k: string | number) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");
const dec = (k: string) => k.replace(/~1/g, "/").replace(/~0/g, "~");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
type Node = { name?: unknown; parameters?: unknown };

/** JSON Pointers to every string in a flagged node that reads a flagged field: the only places a patch may touch. */
export function flaggedPointers(definition: unknown, flags: Flag[]): string[] {
  const nodes = ((definition as { nodes?: Node[] })?.nodes ?? []);
  const out: string[] = [];
  nodes.forEach((n, i) => {
    const keys = flags.filter((f) => f.node === n.name).map((f) => f.fieldPath.split(".").at(-1)!).filter(Boolean);
    if (!keys.length) return;
    const reads = new RegExp(String.raw`\.(?:${keys.map(esc).join("|")})(?![\w$])`);
    const walk = (v: unknown, ptr: string) => {
      if (typeof v === "string") { if (reads.test(v)) out.push(ptr); }
      else if (Array.isArray(v)) v.forEach((x, j) => walk(x, `${ptr}/${j}`));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${ptr}/${enc(k)}`);
    };
    walk(n.parameters, `/nodes/${i}/parameters`);
  });
  return out;
}

export type Applied = { ok: true; definition: unknown; patches: Patch[] } | { ok: false; error: string };

/** Validate and apply a model fix to a copy of the definition. Any op outside `allowed` rejects the whole patch. */
export function applyModelFix(definition: unknown, raw: unknown, allowed: string[]): Applied {
  const parsed = ModelFixSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: `not a valid patch: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
  const scope = new Set(allowed);
  const copy = structuredClone(definition) as Record<string, unknown>;
  const patches: Patch[] = [];
  const seen = new Set<string>();
  for (const { path, value } of parsed.data.patch) {
    if (!scope.has(path)) return { ok: false, error: `${path} is outside the flagged paths (${[...scope].join(", ") || "none"})` };
    if (seen.has(path)) return { ok: false, error: `${path} is patched twice` };
    seen.add(path);
    const keys = path.slice(1).split("/").map(dec);
    const last = keys.pop()!;
    let parent: unknown = copy;
    for (const k of keys) parent = (parent as Record<string, unknown>)?.[k];
    const before = (parent as Record<string, unknown>)?.[last];
    if (typeof before !== "string") return { ok: false, error: `${path} is not a string in the workflow` };
    if (before === value) return { ok: false, error: `${path} is unchanged` };
    (parent as Record<string, unknown>)[last] = value;
    const node = (copy.nodes as Node[])[Number(keys[1])]!.name;
    patches.push({ node: String(node), before, after: value });
  }
  return { ok: true, definition: copy, patches };
}
