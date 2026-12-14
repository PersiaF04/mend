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
  for (const path of [...old.fields.keys()].sort()) {
    const was = old.fields.get(path) as FieldInfo;
    const is = now.fields.get(path);
    if (is) changes.push(...fieldChanges(path, was, is));
    else if (!ancestors(path).some((a) => removed.has(a))) {
      changes.push({ kind: "field-removed", fieldPath: path, before: was.type, after: null, severity: "high" });
    }
  }
  return changes;
}
