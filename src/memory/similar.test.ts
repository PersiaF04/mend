import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fix } from "../core/types.ts";
import { failureQuery, similar, toMatches, type Embedder, type FixStore } from "./similar.ts";
import type { Document } from "./pipelines.ts";

const failure = { message: "Renewal deal has no subscription id", fieldPath: "invoice.subscription", vendor: "stripe" };
const fix = (id: string) => ({ _id: id, workflowId: "w", kind: "structural", summary: id, searchText: id, patches: [] });

function embedder(seen: string[][]): Embedder {
  return { embed: async (texts, inputType) => (seen.push([inputType!, ...texts]), texts.map(() => [1, 0])) };
}

function store(answer: (p: Document[]) => Document[]): FixStore & { calls: Document[][] } {
  const calls: Document[][] = [];
  return { calls, aggregate: (p) => (calls.push(p), { toArray: async () => answer(p) }) };
}

test("query joins message, field path and vendor", () => {
  assert.equal(failureQuery(failure), "Renewal deal has no subscription id invoice.subscription stripe");
  assert.equal(failureQuery({ message: "boom" }), "boom");
});

test("uses $rankFusion and labels hits from scoreDetails", async () => {
  const seen: string[][] = [];
  const fixes = store(() => [
    { ...fix("a"), _score: 0.03, _scoreDetails: { details: [{ inputPipelineName: "lexical", rank: 1 }, { inputPipelineName: "semantic", rank: 2 }] } },
    { ...fix("b"), _score: 0.01, _scoreDetails: { details: [{ inputPipelineName: "semantic", rank: 1 }, { inputPipelineName: "lexical", rank: 0 }] } },
  ]);
  const res = await similar(failure, { fixes, embedder: embedder(seen) });
  assert.deepEqual(seen, [["query", failureQuery(failure)]]);
  assert.equal(res.method, "rankFusion");
  assert.equal(fixes.calls.length, 1);
  const stage = fixes.calls[0]![0] as any;
  assert.equal(stage.$rankFusion.input.pipelines.lexical[0].$search.index, "fixes_search");
  assert.equal(stage.$rankFusion.input.pipelines.semantic[0].$vectorSearch.index, "fixes_vector");
  const tokens = stage.$rankFusion.input.pipelines.lexical[0].$search.compound.should[1].text.query;
  assert.deepEqual(tokens, ["invoice.subscription"]);
  assert.deepEqual(res.hits.map((h) => h.label), ["lexical #1 · semantic #2 → fused #1", "lexical — · semantic #1 → fused #2"]);
  assert.equal(res.hits[0]!.score, 0.03);
  assert.deepEqual(res.hits[1]!.scoreDetails.pipelines, [{ pipeline: "semantic", rank: 1, weight: 1, contribution: 1 / 61 }]);
  assert.equal(res.hits[0]!.scoreDetails.value, 1 / 61 + 1 / 62);
  assert.equal((res.hits[0]!.fix as any)._scoreDetails, undefined, "meta fields stripped");
});

test("falls back to both pipelines plus app RRF when $rankFusion is missing", async () => {
  const fixes = store((p) => {
    const s = p[0] as any;
    if (s.$rankFusion) throw Object.assign(new Error("Unrecognized pipeline stage name: '$rankFusion'"), { code: 40324 });
    return s.$search ? [fix("a"), fix("b")] : [fix("b"), fix("c")];
  });
  const res = await similar(failure, { fixes, embedder: embedder([]), limit: 2 });
  assert.equal(res.method, "app-rrf");
  assert.match(res.note, /fused in the app/);
  assert.equal(fixes.calls.length, 3);
  assert.deepEqual(fixes.calls.slice(1).map((p) => p.at(-1)), [{ $project: { embedding: 0 } }, { $project: { embedding: 0 } }]);
  assert.deepEqual(res.hits.map((h) => [h.fix._id, h.label]), [
    ["b", "lexical #2 · semantic #1 → fused #1"],
    ["a", "lexical #1 · semantic — → fused #2"],
  ]);
});

test("other errors are not swallowed", async () => {
  const fixes = store(() => { throw Object.assign(new Error("auth failed"), { code: 18 }); });
  await assert.rejects(similar(failure, { fixes, embedder: embedder([]) }), /auth failed/);
});

test("weights reach both $rankFusion and the app fallback, and show in scoreDetails", async () => {
  const weights = { lexical: 1, semantic: 3 };
  const rf = store(() => []);
  await similar(failure, { fixes: rf, embedder: embedder([]), weights });
  assert.deepEqual((rf.calls[0]![0] as any).$rankFusion.combination.weights, weights);
  const app = store((p) => {
    const s = p[0] as any;
    if (s.$rankFusion) throw Object.assign(new Error("Unrecognized pipeline stage name: '$rankFusion'"), { code: 40324 });
    return s.$search ? [fix("a"), fix("b")] : [fix("c"), fix("d")];
  });
  const res = await similar(failure, { fixes: app, embedder: embedder([]), weights });
  assert.deepEqual(res.hits.map((h) => h.fix._id), ["c", "d", "a", "b"], "semantic outranks lexical at 1:3");
  assert.equal(res.hits[0]!.scoreDetails.pipelines[0]!.weight, 3);
});

test("when Voyage fails, falls back to Atlas Search alone instead of throwing", async () => {
  const down: Embedder = { embed: async () => { throw new Error("Voyage embeddings failed: 503 overloaded"); } };
  const fixes = store(() => [fix("a"), fix("b")]);
  const res = await similar(failure, { fixes, embedder: down, limit: 1 });
  assert.equal(res.method, "text-only");
  assert.match(res.note, /503 overloaded/);
  assert.equal(fixes.calls.length, 1);
  assert.ok((fixes.calls[0]![0] as any).$search, "lexical pipeline only");
  assert.deepEqual(fixes.calls[0]!.at(-1), { $project: { embedding: 0 } });
  assert.deepEqual(res.hits.map((h) => [h.fix._id, h.label]), [["a", "lexical #1 · semantic — → fused #1"]]);
});

test("app fallback keeps the Atlas Search hits when Vector Search fails, but not the reverse", async () => {
  const noRankFusion = Object.assign(new Error("Unrecognized pipeline stage name: '$rankFusion'"), { code: 40324 });
  const vectorDown = store((p) => {
    const s = p[0] as any;
    if (s.$rankFusion) throw noRankFusion;
    if (s.$vectorSearch) throw new Error("index fixes_vector not ready");
    return [fix("a"), fix("b")];
  });
  const res = await similar(failure, { fixes: vectorDown, embedder: embedder([]), limit: 2 });
  assert.equal(res.method, "text-only");
  assert.match(res.note, /fixes_vector not ready/);
  assert.deepEqual(res.hits.map((h) => [h.fix._id, h.label]), [["a", "lexical #1 · semantic — → fused #1"], ["b", "lexical #2 · semantic — → fused #2"]]);

  const searchDown = store((p) => {
    const s = p[0] as any;
    if (s.$rankFusion) throw noRankFusion;
    if (s.$search) throw new Error("index fixes_search not found");
    return [fix("a")];
  });
  await assert.rejects(similar(failure, { fixes: searchDown, embedder: embedder([]) }), /fixes_search not found/);
});

test("equal scores go newest approved first, renumbered (rehearsals approve the same fix again)", async () => {
  const details = { details: [{ inputPipelineName: "lexical", rank: 1 }, { inputPipelineName: "semantic", rank: 1 }] };
  const s = store(() => [
    { ...fix("older"), approvedAt: new Date("2026-12-14T20:00:00Z"), _score: 0.0328, _scoreDetails: details },
    { ...fix("newer"), approvedAt: new Date("2026-12-14T20:05:00Z"), _score: 0.0328, _scoreDetails: details },
    { ...fix("weaker"), approvedAt: new Date("2026-12-15T00:00:00Z"), _score: 0.01, _scoreDetails: details },
  ]);
  const res = await similar(failure, { fixes: s, embedder: embedder([]) });
  assert.deepEqual(res.hits.map((h) => [h.fix._id, h.fused]), [["newer", 1], ["older", 2], ["weaker", 3]]);
  assert.match(res.hits[1]!.label, /fused #2$/);
});

test("toMatches turns each hit into a contract `matches` doc (#161)", () => {
  const fix = { _id: "fix-old-1", workflowId: "wf-bloom" } as Fix;
  const now = new Date("2026-12-15T10:00:00Z");
  const [m] = toMatches(
    [{ fix, score: 0.03, fused: 1, ranks: { lexical: 1, semantic: 2 }, label: "lexical #1 · semantic #2 → fused #1", scoreDetails: { pipelines: [] } as never }],
    { investigationId: "inv-chg", changeId: "chg", now },
  );
  assert.deepEqual(m, { _id: "match-inv-chg-fix-old-1", changeId: "chg", fixId: "fix-old-1", workflowId: "wf-bloom", label: "lexical #1 · semantic #2 → fused #1", ranks: { lexical: 1, semantic: 2 }, fused: 1, score: 0.03, createdAt: now });
});

test("the same eligibility pre-filter goes on both hybrid branches (#707)", async () => {
  const fixes = store(() => []);
  const eligible = { workspaceId: "ws-a", vendor: "stripe" };
  const res = await similar(failure, { fixes, embedder: embedder([]), eligible });
  const stage = fixes.calls.find((p) => (p[0] as any).$rankFusion)![0] as any;
  assert.equal(res.excluded, null, "nothing to exclude in an empty memory");
  const search = stage.$rankFusion.input.pipelines.lexical[0].$search.compound.filter;
  const vector = stage.$rankFusion.input.pipelines.semantic[0].$vectorSearch.filter;
  const paths = [["approved", true], ["rolledBack", false], ["workspaceId", "ws-a"], ["vendor", "stripe"]];
  assert.deepEqual(search, paths.map(([path, value]) => ({ equals: { path, value } })));
  assert.deepEqual(vector, { $and: paths.map(([p, v]) => ({ [p as string]: { $eq: v } })) });
  const open = store(() => []);
  await similar(failure, { fixes: open, embedder: embedder([]) });
  assert.equal((open.calls[0]![0] as any).$rankFusion.input.pipelines.lexical[0].$search.compound.filter, undefined, "no filter unless asked");
});

test("while the index rebuilds, the query runs unfiltered and ineligible fixes are dropped after (#707)", async () => {
  const rows = [
    { ...fix("other-ws"), workspaceId: "ws-b", vendor: "stripe", approved: true, rolledBack: false },
    { ...fix("ok"), workspaceId: "ws-a", vendor: "stripe", approved: true },
    { ...fix("unapproved"), workspaceId: "ws-a", vendor: "stripe" },
  ];
  const fixes = store((p) => {
    if (JSON.stringify(p).includes('"filter"')) throw new Error("Path 'workspaceId' needs to be indexed as filter");
    return rows.map((r, i) => ({ ...r, _score: 1 / (i + 61), _scoreDetails: { details: [{ inputPipelineName: "lexical", rank: i + 1 }] } }));
  });
  const res = await similar(failure, { fixes, embedder: embedder([]), eligible: { workspaceId: "ws-a", vendor: "stripe" } });
  assert.deepEqual(res.hits.map((h) => h.fix._id), ["ok"]);
  assert.equal(res.hits[0]!.fused, 1);
  assert.match(res.note, /dropped after the search/);
  assert.deepEqual(res.excluded, { fixId: "other-ws", workflowId: "w", summary: "other-ws", workspaceId: "ws-b", vendor: "stripe", reason: "another workspace" });
  assert.equal(res.hits[0]!.query?.excluded?.reason, "another workspace", "recorded for GET /api/incidents/:id/memory");
});
