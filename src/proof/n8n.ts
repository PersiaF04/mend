import { evaluate, parse } from "./safeExpr.ts";

/**
 * Evaluate an n8n parameter value over a recorded item, with `$json` bound to it.
 * `={{ expr }}` alone returns the raw value; text with `{{ }}` inside is interpolated.
 * Plain text (no `{{`) is returned as is. Runs in safeExpr.ts's restricted parser
 * (no vm): no require, no process, no network. A thrown error keeps n8n's message.
 */
export function evalN8n(value: string, json: unknown): unknown {
  const text = value.startsWith("=") ? value.slice(1) : value;
  const whole = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(text);
  if (whole && !whole[1]!.includes("}}")) return run(whole[1]!, json);
  if (!text.includes("{{")) return text;
  return text.replace(/\{\{([\s\S]*?)\}\}/g, (_, code: string) => String(run(code, json) ?? ""));
}

const run = (code: string, json: unknown): unknown => evaluate(parse(code), { $json: json });
