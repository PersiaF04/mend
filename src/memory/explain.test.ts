import { test } from "node:test";
import assert from "node:assert/strict";
import type { VendorChange } from "../core/types.ts";
import { generateFix } from "../fix/generate.ts";
import { memoryContext, similar, toMatches, type FixStore } from "./similar.ts";

const failure = { message: "Renewal deal has no subscription id", fieldPath: "invoice.subscription", vendor: "stripe" };
const fix = (id: string) => ({ _id: id, workflowId: `wf-${id}`, kind: "structural", summary: `fix ${id}`, searchText: id, patches: [] });
const embedder = { embed: async (texts: string[]) => texts.map(() => [0.1, 0.2]) };
const ranked = (lexical: number, semantic: number) => ({ details: [{ inputPipelineName: "lexical", rank: lexical }, { inputPipelineName: "semantic", rank: semantic }] });

test("#667: similar() records the $rankFusion it ran, query vector elided, and the $vectorSearch inside it", async () => {
  const fixes: FixStore = { aggregate: () => ({ toArray: async () => [
    { ...fix("a"), _score: 0.03, _scoreDetails: ranked(1, 2) }, { ...fix("b"), _score: 0.02, _scoreDetails: ranked(2, 1) },
    { ...fix("c"), _score: 0.01, _scoreDetails: ranked(3, 3) }, { ...fix("d"), _score: 0.005, _scoreDetails: ranked(4, 4) },
  ] }) };
  const { hits } = await similar(failure, { fixes, embedder });
  const q = hits[0]!.query!;
  assert.equal(q.method, "rankFusion");
  assert.equal(q.text, "Renewal deal has no subscription id invoice.subscription stripe");
  assert.deepEqual(q.vectorSearch, { index: "fixes_vector", path: "embedding", numCandidates: 200, limit: 10, filter: null });
  const vs = (q.pipelines.rankFusion![0] as any).$rankFusion.input.pipelines.semantic[0].$vectorSearch;
  assert.equal(vs.queryVector, "<voyage query vector, 1024 dims>");

  const docs = toMatches(hits, { investigationId: "inv-1", changeId: "chg-1" });
  assert.equal(docs.filter((d) => d.memory).length, 1, "only the best match carries the record");
  const m = docs[0]!.memory!;
  assert.deepEqual(m.top.map((t) => [t.fixId, t.summary, t.fused]), [["a", "fix a", 1], ["b", "fix b", 2], ["c", "fix c", 3]]);
  assert.deepEqual(m.top[0]!.pipelines.map((p) => [p.pipeline, p.rank]), [["lexical", 1], ["semantic", 2]]);
  assert.equal(m.sentToClaude, memoryContext(hits.map((h) => h.fix)));
  assert.match(m.sentToClaude, /^Past fixes Mend found in memory .*\n- a \(wf-a\): fix a\n- b \(wf-b\): fix b\n- c \(wf-c\): fix c$/);
});

test("#667: without $rankFusion the record names both pipelines and says so", async () => {
  const fixes: FixStore = { aggregate: (p) => ({ toArray: async () => {
    if ((p[0] as any).$rankFusion) throw Object.assign(new Error("Unrecognized pipeline stage name: '$rankFusion'"), { code: 40324 });
    return [fix("a")];
  } }) };
  const q = (await similar(failure, { fixes, embedder })).hits[0]!.query!;
  assert.equal(q.method, "app-rrf");
  assert.match(q.note, /\$rankFusion unavailable/);
  assert.deepEqual(Object.keys(q.pipelines), ["lexical", "semantic"]);
  assert.equal((q.pipelines.semantic![0] as any).$vectorSearch.queryVector, "<voyage query vector, 1024 dims>");
});

test("#667: the memory block is the text Claude is sent with the fix prompt", async () => {
  const change = { _id: "chg-basil", vendor: "stripe", version: "2025-03-31.basil", title: "invoice.subscription removed",
    replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }] } as VendorChange;
  const workflow = { _id: "wf-acme", name: "Acme", definition: { nodes: [{ name: "Map", parameters: { assignments: { assignments: [{ name: "subscriptionId", value: "={{ $json.body.data.object.subscription }}" }] } } }] } };
  const prior = [{ _id: "fix-old", workflowId: "wf-old", summary: "Check parent.type first." }];
  const sent: string[] = [];
  const claude = { beta: { messages: { create: async (b: Record<string, unknown>) => {
    sent.push((b.messages as { content: string }[])[0]!.content);
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ summary: "s", patches: [] }) }] };
  } } } };
  await generateFix({ workflow, change, kind: "structural", priorFixes: prior }, { claude, cache: new Map() });
  assert.ok(sent[0]?.includes(memoryContext(prior)), sent[0]);
});
