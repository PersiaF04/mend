import vm from "node:vm";

/**
 * Evaluate an n8n parameter value over a recorded item, with `$json` bound to it.
 * `={{ expr }}` alone returns the raw value; text with `{{ }}` inside is interpolated.
 * Plain text (no `{{`) is returned as is. Runs in an empty vm context with a time
 * limit: no require, no process, no network. A thrown error keeps n8n's message.
 */
export function evalN8n(value: string, json: unknown): unknown {
  const text = value.startsWith("=") ? value.slice(1) : value;
  const whole = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(text);
  if (whole && !whole[1]!.includes("}}")) return run(whole[1]!, json);
  if (!text.includes("{{")) return text;
  return text.replace(/\{\{([\s\S]*?)\}\}/g, (_, code: string) => String(run(code, json) ?? ""));
}

function run(code: string, json: unknown): unknown {
  try {
    return vm.runInNewContext(`(${code})`, { $json: json }, { timeout: 50 });
  } catch (err) {
    // vm errors come from another realm; rethrow as a local Error with the same text.
    throw new Error((err as { message?: string }).message ?? String(err));
  }
}
