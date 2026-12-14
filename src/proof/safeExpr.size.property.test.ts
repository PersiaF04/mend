/**
 * Property tests for #556 (found under #539): however padStart, split, join and +
 * are combined, the evaluator never builds a string or array over MAX_VALUE.
 * It either returns something small or throws "value too large", and it returns fast.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { evalN8n } from "./n8n.ts";
import { MAX_VALUE } from "./safeExpr.ts";

const size = fc.oneof(fc.integer({ min: 0, max: 50 }), fc.constantFrom(999_999, 1_000_000, 1_000_001, 1e8, 5e8, 1e12));
const { grow } = fc.letrec<{ grow: string }>((tie) => ({
  grow: fc.oneof(
    { depthSize: "small" },
    fc.constantFrom("'ab'", "$json.s", "$json.list"),
    fc.tuple(tie("grow"), size).map(([e, n]) => `String(${e}).padStart(${n}, 'xy')`),
    tie("grow").map((e) => `String(${e}).split('')`),
    fc.tuple(tie("grow"), fc.constantFrom("''", "','", "'0123456789'")).map(([e, sep]) => `String(${e}).split('').join(${sep})`),
    fc.tuple(tie("grow"), tie("grow")).map(([l, r]) => `(${l} + ${r})`),
  ),
}));

test("#556 property: no expression builds a value over MAX_VALUE, and each one is quick", () => {
  fc.assert(
    fc.property(grow, (code) => {
      const started = performance.now();
      let out: unknown;
      try {
        out = evalN8n(`={{ ${code} }}`, { s: "subscription", list: ["a", "b"] });
      } catch (err) {
        assert.ok(err instanceof RangeError || err instanceof TypeError, `${code}: ${String(err)}`);
      }
      if (typeof out === "string" || Array.isArray(out)) assert.ok(out.length <= MAX_VALUE, `${code} built ${out.length}`);
      assert.ok(performance.now() - started < 2_000, `${code} took too long`);
    }),
    { numRuns: 300 },
  );
});

test("#556: the reported payloads stop before they allocate", () => {
  assert.throws(() => evalN8n('={{ "a".padStart(500000000).split("") }}', {}), /value too large/);
  assert.throws(() => evalN8n('={{ "a".padStart(1000000).split("").join("0123456789") }}', {}), /value too large/);
  assert.equal(evalN8n("={{ 'in_42'.padStart(8, '0') }}", {}), "000in_42", "normal padding still works");
});
