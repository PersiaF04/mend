import { test } from "node:test";
import assert from "node:assert/strict";
import {
  exactTokens,
  isRankFusionUnavailable,
  lexicalPipeline,
  rankFusionPipeline,
  ranksFromScoreDetails,
  semanticPipeline,
} from "./pipelines.ts";

const lex = {
  index: "fixes_text",
  text: "Cannot read invoice.subscription on 2025-03-31.basil",
  textPaths: ["error.message"],
  tokens: ["invoice.subscription", "2025-03-31.basil"],
  tokenPaths: ["fieldPaths", "version"],
  limit: 10,
};
const sem = { index: "fixes_vector", path: "embedding", vector: [0.1, 0.2], limit: 10 };

test("pulls exact tokens out of an error message", () => {
  assert.deepEqual(exactTokens(lex.text), ["invoice.subscription", "2025-03-31.basil"]);
  assert.deepEqual(exactTokens("missing customer_id"), ["customer_id"]);
  assert.deepEqual(exactTokens("nothing here"), []);
});

test("lexical pipeline matches text and boosts exact tokens", () => {
  const [search, limit] = lexicalPipeline(lex) as any[];
  assert.equal(search.$search.index, "fixes_text");
  assert.equal(search.$search.compound.should.length, 2);
  assert.deepEqual(search.$search.compound.should[1].text.query, lex.tokens);
  assert.deepEqual(limit, { $limit: 10 });
  const noTokens = lexicalPipeline({ ...lex, tokens: [] }) as any[];
  assert.equal(noTokens[0].$search.compound.should.length, 1);
});

test("semantic pipeline is a single $vectorSearch stage", () => {
  const [stage] = semanticPipeline(sem) as any[];
  assert.deepEqual(stage.$vectorSearch, {
    index: "fixes_vector",
    path: "embedding",
    queryVector: [0.1, 0.2],
    numCandidates: 200,
    limit: 10,
  });
});

test("$rankFusion stage names both pipelines and asks for scoreDetails", () => {
  const p = rankFusionPipeline(lex, sem, 5, ["embedding"]) as any[];
  const rf = p[0].$rankFusion;
  assert.deepEqual(Object.keys(rf.input.pipelines), ["lexical", "semantic"]);
  assert.equal(rf.scoreDetails, true);
  assert.deepEqual(p[1], { $limit: 5 });
  assert.deepEqual(p[2].$addFields._scoreDetails, { $meta: "scoreDetails" });
  assert.deepEqual(p[3], { $project: { embedding: 0 } });
  assert.equal(JSON.stringify(p).includes("$scoreFusion"), false);
  assert.deepEqual(rf.combination.weights, { lexical: 1, semantic: 1 });
  const tuned = rankFusionPipeline(lex, sem, 5, [], { lexical: 2, semantic: 1 }) as any[];
  assert.deepEqual(tuned[0].$rankFusion.combination.weights, { lexical: 2, semantic: 1 });
});

test("reads per-pipeline ranks from scoreDetails", () => {
  const details = {
    value: 0.03,
    details: [
      { inputPipelineName: "lexical", rank: 1, weight: 1 },
      { inputPipelineName: "semantic", rank: 0, weight: 1 },
    ],
  };
  assert.deepEqual(ranksFromScoreDetails(details), { lexical: 1 });
  assert.deepEqual(ranksFromScoreDetails(undefined), {});
});

test("detects a server without $rankFusion", () => {
  assert.equal(isRankFusionUnavailable({ code: 40324, message: "Unrecognized pipeline stage name: '$rankFusion'" }), true);
  assert.equal(isRankFusionUnavailable({ message: "$rankFusion is not allowed in this context" }), true);
  assert.equal(isRankFusionUnavailable({ code: 8, message: "index not found" }), false);
});
