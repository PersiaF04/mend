/**
 * Aggregation pipelines for hybrid search over past breaks and fixes:
 * Atlas Search for exact tokens (`invoice.subscription`, `2025-03-31.basil`),
 * Vector Search for meaning, fused by `$rankFusion` (MongoDB 8.0+, runs on M0).
 */
import { DEFAULT_WEIGHTS, type Weights } from "./rrf.ts";

export type Document = Record<string, unknown>;

export interface LexicalQuery {
  index: string;
  /** Free text, e.g. the error message; analysed with the standard analyser. */
  text: string;
  textPaths: string[];
  /** Exact tokens matched whole against keyword-analysed paths (field paths, vendor, version). */
  tokens: string[];
  tokenPaths: string[];
  limit: number;
}

export interface SemanticQuery {
  index: string;
  path: string;
  vector: number[];
  limit: number;
}

/** Dotted or hyphenated identifiers: `invoice.subscription`, `2025-03-31.basil`, `customer_id`. */
export function exactTokens(text: string): string[] {
  const found = text.match(/[A-Za-z0-9_]+(?:[.\-][A-Za-z0-9_]+)+|[a-z0-9]+_[a-z0-9_]+/g) ?? [];
  return [...new Set(found)];
}

export function lexicalPipeline(q: LexicalQuery): Document[] {
  const should: Document[] = [{ text: { query: q.text, path: q.textPaths } }];
  if (q.tokens.length > 0) {
    // Exact hits count double: they are the strongest evidence of the same break.
    should.push({ text: { query: q.tokens, path: q.tokenPaths, score: { boost: { value: 2 } } } });
  }
  return [{ $search: { index: q.index, compound: { should, minimumShouldMatch: 1 } } }, { $limit: q.limit }];
}

export function semanticPipeline(q: SemanticQuery): Document[] {
  return [
    {
      $vectorSearch: {
        index: q.index,
        path: q.path,
        queryVector: q.vector,
        numCandidates: Math.max(q.limit * 20, 100),
        limit: q.limit,
      },
    },
  ];
}

/** One `$rankFusion` stage over both pipelines, with `scoreDetails` for the UI breakdown. */
export function rankFusionPipeline(
  lexical: LexicalQuery,
  semantic: SemanticQuery,
  limit: number,
  hide: string[] = [],
  weights: Weights = DEFAULT_WEIGHTS,
): Document[] {
  const project: Document = Object.fromEntries(hide.map((f) => [f, 0]));
  return [
    {
      $rankFusion: {
        input: { pipelines: { lexical: lexicalPipeline(lexical), semantic: semanticPipeline(semantic) } },
        combination: { weights: { lexical: weights.lexical, semantic: weights.semantic } },
        scoreDetails: true,
      },
    },
    { $limit: limit },
    { $addFields: { _score: { $meta: "score" }, _scoreDetails: { $meta: "scoreDetails" } } },
    ...(hide.length ? [{ $project: project }] : []),
  ];
}

/** Reads `{ details: [{ inputPipelineName, rank }] }` from `$rankFusion` scoreDetails. */
export function ranksFromScoreDetails(details: unknown): { lexical?: number; semantic?: number } {
  const out: { lexical?: number; semantic?: number } = {};
  const list = (details as { details?: unknown })?.details;
  if (!Array.isArray(list)) return out;
  for (const d of list as { inputPipelineName?: string; rank?: number }[]) {
    if ((d.inputPipelineName === "lexical" || d.inputPipelineName === "semantic") && typeof d.rank === "number" && d.rank > 0) {
      out[d.inputPipelineName] = d.rank;
    }
  }
  return out;
}

/** True when the server doesn't know `$rankFusion` (unrecognised stage, or not enabled). */
export function isRankFusionUnavailable(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  if (e?.code === 40324) return true; // "Unrecognized pipeline stage name"
  return /\$rankFusion/.test(e?.message ?? "") && /not (allowed|supported|enabled)|unrecognized/i.test(e?.message ?? "");
}
