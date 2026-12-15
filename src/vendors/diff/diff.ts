import { flattenSpec } from "./flatten.ts";
import type { FieldInfo, OpenApiSpec, SpecChange } from "./types.ts";

/** "a.b[].c" -> ["a", "a.b", "a.b[]"]: every path a reader passes through first. */
function ancestors(path: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < path.length; i++) {
    if (path[i] === "." || path.startsWith("[]", i)) out.push(path.slice(0, i));
  }
  return out;
}

const types = (f: FieldInfo): string[] => f.type.split("|");

/** Changes to a field that exists in both versions. */
function fieldChanges(path: string, old: FieldInfo, now: FieldInfo): SpecChange[] {
  const out: SpecChange[] = [];
  if (old.type !== now.type) {
    const lost = types(old).some((t) => !types(now).includes(t));
    out.push({ kind: "type-changed", fieldPath: path, before: old.type, after: now.type, severity: lost ? "high" : "medium" });
  }
  if (!old.required && now.required) {
    out.push({ kind: "newly-required", fieldPath: path, before: "optional", after: "required", severity: "medium" });
  }
  if (old.enum && now.enum && old.enum.some((v) => !now.enum?.includes(v))) {
    out.push({ kind: "enum-narrowed", fieldPath: path, before: old.enum.join(","), after: now.enum.join(","), severity: "medium" });
  }
  return out;
}

const leaf = (path: string) => path.split(".").at(-1)!.replace(/\[\]$/, "");
const words = (s = "") => new Set(s.toLowerCase().match(/[a-z0-9_]+/g) ?? []);

/** Jaccard similarity of two descriptions' words; 0 when either has none. */
export function similarity(a?: string, b?: string): number {
  const x = words(a), y = words(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared ? shared / (x.size + y.size - shared) : 0;
}

/**
 * Where a removed field moved to: a field new in this version with the same name. One such
 * field is the move; among several, the clear best description match, else none.
 */
function moveTarget(path: string, was: FieldInfo, added: Map<string, FieldInfo>): string | undefined {
  const scored = [...added].filter(([p]) => leaf(p) === leaf(path) && !p.startsWith(`${path}.`))
    .map(([p, f]) => ({ p, score: similarity(was.description, f.description) }))
    .sort((a, b) => b.score - a.score || a.p.localeCompare(b.p));
  if (scored.length === 1) return scored[0]!.p;
  const [best, next] = scored;
  return best && best.score >= 0.3 && best.score > next!.score ? best.p : undefined;
}

/**
 * Classify the breaking changes between two versions of a vendor's OpenAPI spec.
 * Additions are not breaking and are not reported. A removed object reports once,
 * not once per field inside it.
 */
export function diffSpecs(before: OpenApiSpec, after: OpenApiSpec): SpecChange[] {
  const old = flattenSpec(before);
  const now = flattenSpec(after);
  const changes: SpecChange[] = [];

  for (const op of [...old.endpoints].sort()) {
    if (!now.endpoints.has(op)) changes.push({ kind: "endpoint-removed", fieldPath: op, before: op, after: null, severity: "high" });
  }

  const removed = new Set([...old.fields.keys()].filter((p) => !now.fields.has(p)));
  const added = new Map([...now.fields].filter(([p]) => !old.fields.has(p)));
  for (const path of [...old.fields.keys()].sort()) {
    const was = old.fields.get(path) as FieldInfo;
    const is = now.fields.get(path);
    if (is) changes.push(...fieldChanges(path, was, is));
    else if (!ancestors(path).some((a) => removed.has(a))) {
      const to = moveTarget(path, was, added);
      changes.push(to
        ? { kind: "field-moved", fieldPath: path, before: path, after: to, severity: "high" }
        : { kind: "field-removed", fieldPath: path, before: was.type, after: null, severity: "high" });
    }
  }
  return changes;
}
