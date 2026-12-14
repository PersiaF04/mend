/**
 * similar(failure): the fix memory lookup. Exact error tokens from Atlas Search plus
 * meaning from Voyage vectors, fused by `$rankFusion` on the server, or by the same
 * RRF maths in the app when the server has no `$rankFusion`.
 */
import { FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX } from "../core/db.ts";
import type { Failure, Fix } from "../core/types.ts";
import type { InputType } from "../adapters/voyage.ts";
import {
  exactTokens, isRankFusionUnavailable, lexicalPipeline, rankFusionPipeline, ranksFromScoreDetails, semanticPipeline,
  type Document, type LexicalQuery, type SemanticQuery,
} from "./pipelines.ts";
import { explain, fuse, type PipelineName } from "./rrf.ts";

/** Anything that embeds like Voyage: the real VoyageEmbedder or lane 0's FakeVoyage. */
export interface Embedder {
  embed(texts: string[], inputType?: InputType): Promise<number[][]>;
}

/** The slice of `Collection<Fix>` similar() needs, so tests can stub it. */
export interface FixStore {
  aggregate(pipeline: Document[]): { toArray(): Promise<Document[]> };
}

export interface SimilarHit {
  fix: Fix;
  score: number;
  fused: number;
  ranks: Partial<Record<PipelineName, number>>;
  /** "lexical #1 · semantic #2 → fused #1" */
  label: string;
}

export interface SimilarResult {
  method: "rankFusion" | "app-rrf";
  note: string;
  hits: SimilarHit[];
}

const HIDE = ["embedding"];

/** The text both search and embedding see: what broke, where, and whose API. */
export function failureQuery(f: Pick<Failure, "message" | "fieldPath" | "vendor">): string {
  return [f.message, f.fieldPath, f.vendor].filter(Boolean).join(" ");
}

export async function similar(
  failure: Pick<Failure, "message" | "fieldPath" | "vendor">,
  deps: { fixes: FixStore; embedder: Embedder; limit?: number },
): Promise<SimilarResult> {
  const limit = deps.limit ?? 5;
  const text = failureQuery(failure);
  const tokens = [...new Set([...(failure.fieldPath ? [failure.fieldPath] : []), ...exactTokens(text)])];
  const [vector] = await deps.embedder.embed([text], "query");
  const lexical: LexicalQuery = {
    index: FIXES_SEARCH_INDEX.name!, text, textPaths: ["searchText", "summary"], tokens, tokenPaths: ["searchText"], limit: limit * 2,
  };
  const semantic: SemanticQuery = { index: FIXES_VECTOR_INDEX.name!, path: "embedding", vector: vector!, limit: limit * 2 };

  try {
    const docs = await deps.fixes.aggregate(rankFusionPipeline(lexical, semantic, limit, HIDE)).toArray();
    const hits = docs.map(({ _score, _scoreDetails, ...fix }, i) => {
      const ranks = ranksFromScoreDetails(_scoreDetails);
      return { fix: fix as Fix, score: Number(_score ?? 0), fused: i + 1, ranks, label: explain({ ranks, fused: i + 1 }) };
    });
    return { method: "rankFusion", note: "Fused on Atlas by $rankFusion (Atlas Search + Vector Search).", hits };
  } catch (err) {
    if (!isRankFusionUnavailable(err)) throw err;
  }

  const hide = { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) };
  const [lex, sem] = await Promise.all([
    deps.fixes.aggregate([...lexicalPipeline(lexical), hide]).toArray(),
    deps.fixes.aggregate([...semanticPipeline(semantic), hide]).toArray(),
  ]);
  const hits = fuse({ lexical: lex, semantic: sem }, (d) => String(d._id))
    .slice(0, limit)
    .map((r) => ({ fix: r.doc as Fix, score: r.score, fused: r.fused, ranks: r.ranks, label: explain(r) }));
  return { method: "app-rrf", note: "$rankFusion unavailable here; ran Atlas Search and Vector Search, fused in the app (RRF, k = 60).", hits };
}
