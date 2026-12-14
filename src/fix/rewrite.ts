import type { Patch, VendorChange } from "../core/types.ts";

export type FixKind = "naive" | "structural";

/** Field path relative to its vendor object: "invoice.subscription" -> ["subscription"]. */
const rel = (path: string) => path.split(".").slice(1);

/**
 * Rewrite every read of a replaced field in one expression.
 * naive: a rename to the new path. structural: when the new path sits under a typed
 * parent (Stripe's `parent.type` discriminator), check the type first and yield null
 * for objects that have no such parent, e.g. one-off invoices with no subscription.
 */
export function rewriteExpression(text: string, change: VendorChange, kind: FixKind): string {
  let out = text;
  for (const { from, to } of change.replacements) {
    const [key] = rel(from).slice(-1);
    const target = rel(to);
    if (!key || target.length === 0) continue;
    const base = String.raw`(\$(?:json|\([^)]*\)\.item\.json)(?:\??\.(?!${key}\b)[A-Za-z_$][\w$]*)*)`;
    const re = new RegExp(String.raw`${base}\??\.${key}(?![\w$])`, "g");
    out = out.replace(re, (_, b: string) => {
      const read = `${b}.${target.join(".")}`;
      if (kind === "naive" || target.length < 3) return read;
      return `(${b}.${target[0]}?.type === '${target[1]}' ? ${read} : null)`;
    });
  }
  return out;
}

/** Walk any platform JSON; rewrite each string, recording a Patch for the node it sits in. */
export function rewriteDefinition(definition: unknown, change: VendorChange, kind: FixKind): { definition: unknown; patches: Patch[] } {
  const patches: Patch[] = [];
  const walk = (value: unknown, node: string): unknown => {
    if (typeof value === "string") {
      const after = rewriteExpression(value, change, kind);
      if (after !== value) patches.push({ node, before: value, after });
      return after;
    }
    if (Array.isArray(value)) return value.map((v) => walk(v, node));
    if (value && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      const here = typeof obj.name === "string" && "parameters" in obj ? obj.name : node;
      return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, walk(v, here)]));
    }
    return value;
  };
  return { definition: walk(definition, "workflow"), patches };
}
