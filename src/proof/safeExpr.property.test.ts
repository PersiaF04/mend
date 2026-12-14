/**
 * Property tests for the restricted n8n evaluator (#203, #539): whatever expression
 * a patch or a customer workflow carries, it never hands back a function, a
 * prototype or the host realm, and never mutates the item or Object.prototype.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { evalN8n } from "./n8n.ts";

const BANNED = ["__proto__", "constructor", "prototype", "__defineGetter__", "__lookupGetter__"];
const SAFE = ["a", "b", "data", "parent", "subscription", "length", "0", "toString", "valueOf", "hasOwnProperty", "__defineSetter__"];
const METHODS = ["toString", "toUpperCase", "trim", "slice", "split", "join", "includes", "constructor", "call", "apply", "bind"];

/** A key written as a string literal, sometimes split in two so it only exists at run time. */
const keyLit = fc.oneof(fc.constantFrom(...BANNED), fc.constantFrom(...SAFE)).chain((k) =>
  fc.nat(k.length).map((cut) => (cut === 0 ? `'${k}'` : `('${k.slice(0, cut)}' + '${k.slice(cut)}')`)),
);

const { expr } = fc.letrec<{ expr: string; base: string }>((tie) => ({
  base: fc.oneof(
    fc.constantFrom("$json", "$json.a", "$json.data", "'s'", "1", "[]", "null", "String", "Number", "this", "globalThis", "process"),
    fc.constantFrom(...SAFE).map((k) => `$json.${k}`),
  ),
  expr: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    tie("base"),
    fc.tuple(tie("expr"), fc.constantFrom(".", "?."), fc.constantFrom(...BANNED, ...SAFE, ...METHODS)).map(([e, dot, k]) => `${e}${dot}${k}`),
    fc.tuple(tie("expr"), fc.constantFrom("", "?."), keyLit).map(([e, dot, k]) => `${e}${dot}[${k}]`),
    fc.tuple(tie("expr"), fc.array(tie("expr"), { maxLength: 2 })).map(([e, a]) => `${e}(${a.join(", ")})`),
    fc.tuple(tie("expr"), fc.constantFrom("||", "??", "&&", "+", "==="), tie("expr")).map(([l, op, r]) => `(${l} ${op} ${r})`),
    fc.tuple(tie("expr"), tie("expr"), tie("expr")).map(([c, a, b]) => `(${c} ? ${a} : ${b})`),
  ),
}));

const item = fc.oneof(
  fc.jsonValue(),
  fc.constant(JSON.parse('{"a":"s","data":[{"a":1}],"__proto__":{"polluted":true},"constructor":{"name":"x"}}')),
);

const INTRINSICS = new Set<unknown>([Object.prototype, Function.prototype, Array.prototype, String.prototype,
  Number.prototype, globalThis, process, Object, Function]);

/** True when `v` (or anything inside it) is a function or a host intrinsic. */
function escapes(v: unknown, seen = new Set<unknown>()): boolean {
  if (typeof v === "function" || INTRINSICS.has(v)) return true;
  if (v === null || typeof v !== "object" || seen.has(v)) return false;
  seen.add(v);
  return Object.values(v).some((x) => escapes(x, seen));
}

test("property: no expression returns a function, a prototype or the host realm", () => {
  fc.assert(
    fc.property(expr, item, (code, json) => {
      const before = JSON.stringify(json);
      let out: unknown;
      try { out = evalN8n(`={{ ${code} }}`, json); } catch { out = undefined; }
      assert.ok(!escapes(out), `${code} escaped`);
      assert.equal(JSON.stringify(json), before, `${code} mutated the item`);
      assert.equal(({} as Record<string, unknown>).polluted, undefined);
    }),
    { numRuns: 2000 },
  );
});

test("property: reading a banned key from a real object always throws", () => {
  const holder = fc.constantFrom("$json", "$json.a", "$json.data", "$json.data[0]", "'s'", "1", "(1 + 1)");
  fc.assert(
    fc.property(holder, fc.constantFrom(...BANNED), fc.nat(16), fc.boolean(), (h, k, cut, opt) => {
      const at = cut % (k.length + 1);
      const lit = at === 0 ? `'${k}'` : `'${k.slice(0, at)}' + '${k.slice(at)}'`;
      for (const code of [`${h}${opt ? "?." : ""}[${lit}]`, `${h}${opt ? "?." : "."}${k}`])
        assert.throws(() => evalN8n(`={{ ${code} }}`, { a: "s", data: [{ a: 1 }] }), /not allowed/, code);
    }),
    { numRuns: 500 },
  );
});
