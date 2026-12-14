import { test } from "node:test";
import assert from "node:assert/strict";
import { RRF_K, explain, fuse } from "./rrf.ts";

const id = (d: { id: string }) => d.id;

test("fuses two lists with reciprocal rank fusion", () => {
  const out = fuse(
    {
      lexical: [{ id: "a" }, { id: "b" }],
      semantic: [{ id: "b" }, { id: "c" }],
    },
    id,
  );
  assert.deepEqual(
    out.map((h) => [h.doc.id, h.fused, h.ranks]),
    [
      ["b", 1, { lexical: 2, semantic: 1 }],
      ["a", 2, { lexical: 1 }],
      ["c", 3, { semantic: 2 }],
    ],
  );
  assert.equal(out[0].score, 1 / (RRF_K + 2) + 1 / (RRF_K + 1));
});

test("weights shift the order", () => {
  const out = fuse({ lexical: [{ id: "a" }], semantic: [{ id: "b" }] }, id, {
    lexical: 1,
    semantic: 2,
  });
  assert.equal(out[0].doc.id, "b");
});

test("ignores a duplicate inside one list", () => {
  const out = fuse({ lexical: [{ id: "a" }, { id: "a" }], semantic: [] }, id);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].ranks, { lexical: 1 });
});

test("explains a hit for the UI", () => {
  assert.equal(explain({ ranks: { lexical: 1, semantic: 2 }, fused: 1 }), "lexical #1 · semantic #2 → fused #1");
  assert.equal(explain({ ranks: { semantic: 3 }, fused: 2 }), "lexical — · semantic #3 → fused #2");
});
