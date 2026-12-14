/**
 * Reads a property-access chain from source text, as used in workflow expressions:
 * `.a.b`, `?.a`, `["a"]`, `['a']`, `[0]`. Array indexes become `[]`, so
 * `lines.data[0].price` and `lines.data[3].price` give the same path.
 * A trailing name followed by `(` is a method call (`.toUpperCase()`) and is dropped.
 */
export function readAccessChain(src: string, start: number): { segments: string[]; end: number } {
  const segments: string[] = [];
  let i = start;
  for (;;) {
    const rest = src.slice(i);
    const dot = /^\??\.\s*([A-Za-z_$][\w$]*)/.exec(rest);
    if (dot) {
      const after = src.slice(i + dot[0].length);
      if (/^\s*\(/.test(after) || JS_PROPS.has(dot[1]!)) break;
      segments.push(dot[1]!);
      i += dot[0].length;
      continue;
    }
    const str = /^(?:\?\.)?\[\s*(["'`])((?:(?!\1).)*)\1\s*\]/.exec(rest);
    if (str) {
      segments.push(str[2]!);
      i += str[0].length;
      continue;
    }
    const idx = /^(?:\?\.)?\[\s*\d+\s*\]/.exec(rest);
    if (idx && segments.length > 0) {
      segments[segments.length - 1] += "[]";
      i += idx[0].length;
      continue;
    }
    break;
  }
  return { segments, end: i };
}

/** Built-in JS properties that are never vendor fields. */
const JS_PROPS = new Set(["length"]);

/** Joins segments into a dotted path, or returns undefined for an empty chain. */
export function joinPath(segments: readonly string[]): string | undefined {
  return segments.length > 0 ? segments.join(".") : undefined;
}

/**
 * Strips a known envelope prefix from a path. Webhook events wrap the object in
 * `data.object`, so `data.object.subscription` on an invoice event reads `subscription`.
 */
export function stripPrefix(segments: readonly string[], prefix: readonly string[]): string[] {
  const matches = prefix.every((p, n) => segments[n] === p);
  return matches ? segments.slice(prefix.length) : [...segments];
}
