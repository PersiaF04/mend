import type { FieldInfo, FlatSpec, OpenApiSchema, OpenApiSpec } from "./types.ts";

const METHODS = ["get", "put", "post", "delete", "patch", "head", "options"];
/** Deep enough for Stripe's nesting, shallow enough to stop runaway recursion. */
const MAX_DEPTH = 6;

/** Flatten every component schema of an OpenAPI 3 spec into dotted field paths. */
export function flattenSpec(spec: OpenApiSpec): FlatSpec {
  const schemas = spec.components?.schemas ?? {};
  const fields = new Map<string, FieldInfo>();
  for (const [name, schema] of Object.entries(schemas)) {
    walk(schema, name, schemas, fields, new Set([name]), 0);
  }
  const endpoints = new Set<string>();
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    for (const method of Object.keys(item)) {
      if (METHODS.includes(method)) endpoints.add(`${method.toUpperCase()} ${path}`);
    }
  }
  return { fields, endpoints };
}

function refName(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

/** The object-shaped members of a schema, after following refs and unions. */
function members(schema: OpenApiSchema, schemas: Record<string, OpenApiSchema>, seen: Set<string>): Array<{ s: OpenApiSchema; seen: Set<string> }> {
  if (schema.$ref) {
    const name = refName(schema.$ref);
    const target = schemas[name];
    if (!target || seen.has(name)) return [];
    return members(target, schemas, new Set([...seen, name]));
  }
  const union = [...(schema.anyOf ?? []), ...(schema.oneOf ?? []), ...(schema.allOf ?? [])];
  if (union.length > 0) return union.flatMap((m) => members(m, schemas, seen));
  return [{ s: schema, seen }];
}

function typeOf(schema: OpenApiSchema, schemas: Record<string, OpenApiSchema>, seen: Set<string>): string {
  const types = new Set<string>();
  for (const { s } of members(schema, schemas, seen)) {
    const t = s.type ?? (s.properties ? "object" : undefined);
    for (const one of Array.isArray(t) ? t : t ? [t] : []) types.add(one);
    if (s.nullable) types.add("null");
  }
  if (schema.nullable) types.add("null");
  return [...types].sort().join("|") || "unknown";
}

/** Stripe's expandable field: an id string or the full object, which is diffed under its own name. */
function isExpandable(schema: OpenApiSchema): boolean {
  const union = schema.anyOf ?? schema.oneOf ?? [];
  return union.some((m) => m.type === "string") && union.some((m) => m.$ref !== undefined);
}

function walk(schema: OpenApiSchema, path: string, schemas: Record<string, OpenApiSchema>, out: Map<string, FieldInfo>, seen: Set<string>, depth: number): void {
  if (depth >= MAX_DEPTH) return;
  for (const { s, seen: inner } of members(schema, schemas, seen)) {
    if (s.items) walk(s.items, `${path}[]`, schemas, out, inner, depth + 1);
    const required = new Set(s.required ?? []);
    for (const [key, child] of Object.entries(s.properties ?? {})) {
      const childPath = `${path}.${key}`;
      const prev = out.get(childPath);
      const type = typeOf(child, schemas, inner);
      const enumValues = members(child, schemas, inner).flatMap(({ s: m }) => (m.enum ?? []).map(String));
      const description = child.description ?? prev?.description;
      out.set(childPath, {
        type: prev && prev.type !== type ? [...new Set([...prev.type.split("|"), ...type.split("|")])].sort().join("|") : type,
        required: (prev?.required ?? false) || required.has(key),
        ...(enumValues.length > 0 ? { enum: [...new Set([...(prev?.enum ?? []), ...enumValues])].sort() } : {}),
        ...(description ? { description } : {}),
      });
      if (!isExpandable(child)) walk(child, childPath, schemas, out, inner, depth + 1);
    }
  }
}
