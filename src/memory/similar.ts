/**
 * similar(failure): the fix memory lookup. Exact error tokens from Atlas Search plus
 * meaning from Voyage vectors, fused by `$rankFusion` on the server, or by the same
 * RRF maths in the app when the server has no `$rankFusion`.
 */
import { FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX } from "../core/db.ts";
import { MatchSchema, type Failure, type Fix, type Match } from "../core/types.ts";
import type { InputType } from "../adapters/voyage.ts";
import {
  exactTokens, isRankFusionUnavailable, lexicalPipeline, rankFusionPipeline, ranksFromScoreDetails, semanticPipeline,
  type Document, type LexicalQuery, type SemanticQuery,
} from "./pipelines.ts";
import { DEFAULT_WEIGHTS, explain, fuse, scoreDetails, type PipelineName, type ScoreDetails, type Weights } from "./rrf.ts";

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
  /** Per-pipeline rank, weight and contribution: why this past fix matched. */
  scoreDetails: ScoreDetails;
}

export interface SimilarResult {
  method: "rankFusion" | "app-rrf" | "text-only";
  note: string;
  hits: SimilarHit[];
}

const HIDE = ["embedding"];

/** The text both search and embedding see: what broke, where, and whose API. */
export function failureQuery(f: Pick<Failure, "message" | "fieldPath" | "vendor">): string {
  return [f.message, f.fieldPath, f.vendor].filter(Boolean).join(" ");
}

const newest = (f: Fix) => new Date(f.approvedAt ?? f.createdAt ?? 0).getTime() || 0;

/**
 * Equal fused scores (the same fix approved twice in rehearsals, or two identical texts)
 * go newest first: the latest approved patch is the one a person just proved.
 */
export function newestOnTies(hits: SimilarHit[], weights: Weights = DEFAULT_WEIGHTS): SimilarHit[] {
  return [...hits]
    .sort((a, b) => b.score - a.score || newest(b.fix) - newest(a.fix))
    .map((h, i) => {
      if (h.fused === i + 1) return h;
      const details = scoreDetails({ ranks: h.ranks, fused: i + 1 }, weights);
      return { ...h, fused: i + 1, label: details.label, scoreDetails: details };
    });
}

export async function similar(
  failure: Pick<Failure, "message" | "fieldPath" | "vendor">,
  deps: { fixes: FixStore; embedder: Embedder; limit?: number; weights?: Weights },
): Promise<SimilarResult> {
  const limit = deps.limit ?? 5;
  const weights = deps.weights ?? DEFAULT_WEIGHTS;
  const text = failureQuery(failure);
  const tokens = [...new Set([...(failure.fieldPath ? [failure.fieldPath] : []), ...exactTokens(text)])];
  const lexical: LexicalQuery = {
    index: FIXES_SEARCH_INDEX.name!, text, textPaths: ["searchText", "summary"], tokens, tokenPaths: ["searchText"], limit: limit * 2,
  };
  // Voyage down or slow must not break the memory step on stage: exact tokens still find the fix.
  const vector = await deps.embedder.embed([text], "query").then(([v]) => v, (err: unknown) => err as Error);
  if (!Array.isArray(vector)) {
    const docs = await deps.fixes.aggregate([...lexicalPipeline(lexical), { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) }]).toArray();
    const hits = docs.slice(0, limit).map((doc, i) => {
      const details = scoreDetails({ ranks: { lexical: i + 1 }, fused: i + 1 }, weights);
      return { fix: doc as Fix, score: details.value, fused: i + 1, ranks: details.ranks, label: details.label, scoreDetails: details };
    });
    return { method: "text-only", note: `Embeddings unavailable (${(vector?.message ?? "no vector").slice(0, 120)}); matched on Atlas Search alone.`, hits };
  }
  const semantic: SemanticQuery = { index: FIXES_VECTOR_INDEX.name!, path: "embedding", vector, limit: limit * 2 };

  try {
    const docs = await deps.fixes.aggregate(rankFusionPipeline(lexical, semantic, limit, HIDE, weights)).toArray();
    const hits = docs.map(({ _score, _scoreDetails, ...fix }, i) => {
      const ranks = ranksFromScoreDetails(_scoreDetails);
      const details = scoreDetails({ ranks, fused: i + 1 }, weights);
      return { fix: fix as Fix, score: Number(_score ?? 0), fused: i + 1, ranks, label: details.label, scoreDetails: details };
    });
    return { method: "rankFusion", note: "Fused on Atlas by $rankFusion (Atlas Search + Vector Search).", hits: newestOnTies(hits, weights) };
  } catch (err) {
    if (!isRankFusionUnavailable(err)) throw err;
  }

  const hide = { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) };
  const [lex, sem] = await Promise.allSettled([
    deps.fixes.aggregate([...lexicalPipeline(lexical), hide]).toArray(),
    deps.fixes.aggregate([...semanticPipeline(semantic), hide]).toArray(),
  ]);
  if (lex.status === "rejected") throw lex.reason;
  // A vector index still building (or missing) must not hide the exact-token match.
  const vectorOk = sem.status === "fulfilled";
  const hits = fuse({ lexical: lex.value, semantic: vectorOk ? sem.value : [] }, (d) => String(d._id), weights)
    .slice(0, limit)
    .map((r) => ({ fix: r.doc as Fix, score: r.score, fused: r.fused, ranks: r.ranks, label: explain(r), scoreDetails: scoreDetails(r, weights) }));
  const note = vectorOk
    ? "$rankFusion unavailable here; ran Atlas Search and Vector Search, fused in the app (RRF, k = 60)."
    : `$rankFusion unavailable and Vector Search failed (${String((sem.reason as Error)?.message ?? sem.reason).slice(0, 120)}); matched on Atlas Search alone.`;
  return { method: vectorOk ? "app-rrf" : "text-only", note, hits: newestOnTies(hits, weights) };
}

/** One `matches` document per hit, so the "matched" stage fires live over the change stream (#161). */
export function toMatches(hits: SimilarHit[], on: { investigationId: string; failureId?: string; changeId?: string; now?: Date }): Match[] {
  const createdAt = on.now ?? new Date();
  return hits.map((h) => MatchSchema.parse({
    _id: `match-${on.investigationId}-${h.fix._id}`, ...(on.failureId && { failureId: on.failureId }), ...(on.changeId && { changeId: on.changeId }),
    fixId: h.fix._id, workflowId: h.fix.workflowId, label: h.label, ranks: h.ranks, fused: h.fused, score: h.score, createdAt,
  }));
}
