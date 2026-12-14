import { evalN8n } from "./n8n.ts";

/**
 * A workflow's field mappings as data, so a replay can evaluate them over recorded
 * inputs with no side effects: no network, no credentials, no writes.
 *
 * A path reads like JavaScript: reading a property of null or undefined throws,
 * the same TypeError a real n8n Code or Set node raises. A guard (`if`) reads its
 * path safely, like optional chaining, so a structural fix can check before reading.
 */
export type Expr =
  | string // an n8n expression, e.g. "={{ $json.total }}"
  | { path: string }
  | { literal: unknown }
  | { if: Cond; then: Expr; else: Expr };

/** True when the value at `path` (read safely) equals `equals`. */
export type Cond = { path: string; equals: unknown };

/** Output field name to the expression that fills it. */
export type Mapping = Record<string, Expr>;

export function readPath(input: unknown, path: string): unknown {
  let current: unknown = input;
  for (const key of path.split(".")) {
    if (current === null || current === undefined) {
      throw new TypeError(`Cannot read properties of ${current} (reading '${key}') in ${path}`);
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function readPathSafe(input: unknown, path: string): unknown {
  try {
    return readPath(input, path);
  } catch {
    return undefined;
  }
}

export function evalExpr(expr: Expr, input: unknown): unknown {
  if (typeof expr === "string") return evalN8n(expr, input);
  if ("literal" in expr) return expr.literal;
  if ("path" in expr) return readPath(input, expr.path);
  return readPathSafe(input, expr.if.path) === expr.if.equals
    ? evalExpr(expr.then, input)
    : evalExpr(expr.else, input);
}

/** Evaluate every field; a missing value is written as null, as a CRM node would. */
export function applyMapping(mapping: Mapping, input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [field, expr] of Object.entries(mapping)) {
    out[field] = evalExpr(expr, input) ?? null;
  }
  return out;
}
