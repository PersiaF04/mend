/**
 * similar(failure): the fix memory lookup. Exact error tokens from Atlas Search plus
 * meaning from Voyage vectors, fused by `$rankFusion` on the server, or by the same
 * RRF maths in the app when the server has no `$rankFusion`.
 */
import { FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX, VECTOR_DIMENSIONS } from "../core/db.ts";
import { MatchSchema, type Failure, type Fix, type Match } from "../core/types.ts";
import type { InputType } from "../adapters/voyage.ts";
import {
  eligibleMql, eligibleSearch, exactTokens, ineligible, isFilterNotIndexed, isRankFusionUnavailable, lexicalPipeline, rankFusionPipeline,
  ranksFromScoreDetails, semanticPipeline, withoutPreFilter, type Document, type Eligibility, type LexicalQuery, type SemanticQuery,
} from "./pipelines.ts";
import { DEFAULT_WEIGHTS, explain, fuse, scoreDetails, type PipelineName, type ScoreDetails, type Weights } from "./rrf.ts";
import { shapeOnly } from "./shape.ts";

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
  /** The query that found it, kept for GET /api/incidents/:id/memory (#667). */
  query?: MemoryQuery;
}

/** What similar() sent to Atlas, recorded at match time (#667). The 1024 floats of the query vector are elided. */
export interface MemoryQuery {
  method: SimilarResult["method"];
  note: string;
  /** Searched by Atlas Search and embedded by Voyage for $vectorSearch. */
  text: string;
  vectorSearch: { index: string; path: string; numCandidates: number; limit: number; filter: Document | null } | null;
  /** Each aggregate exactly as run, by name: `rankFusion`, or `lexical` and `semantic`. */
  pipelines: Record<string, Document[]>;
  /** The candidate the eligibility pre-filter kept out, when one was asked for (#707). */
  excluded?: Excluded | null;
}

const VECTOR = `<voyage query vector, ${VECTOR_DIMENSIONS} dims>`;
const elide = (p: Document[]): Document[] => JSON.parse(JSON.stringify(p, (k, v) => (k === "queryVector" ? VECTOR : v)));
function record(hits: SimilarHit[], q: Omit<MemoryQuery, "vectorSearch" | "pipelines">, pipelines: Record<string, Document[]>, semantic?: SemanticQuery) {
  const vs = semantic && (semanticPipeline(semantic)[0]!.$vectorSearch as { numCandidates: number; filter?: Document });
  const query: MemoryQuery = {
    ...q, pipelines: Object.fromEntries(Object.entries(pipelines).map(([k, p]) => [k, elide(p)])),
    vectorSearch: semantic && vs ? { index: semantic.index, path: semantic.path, numCandidates: vs.numCandidates, limit: semantic.limit, filter: vs.filter ?? null } : null,
  };
  return hits.map((h) => ({ ...h, query }));
}

/** The memory block the fix prompt hands Claude (src/fix/generate.ts), best match first. */
export function memoryContext(fixes: (Pick<Fix, "_id" | "workflowId"> & { summary?: string })[]): string {
  if (!fixes.length) return "";
  return ["Past fixes Mend found in memory (Atlas $vectorSearch + Atlas Search), best first:", ...fixes.slice(0, 3).map((f) => `- ${f._id} (${f.workflowId}): ${f.summary ?? ""}`)].join("\n");
}

export interface SimilarResult {
  method: "rankFusion" | "app-rrf" | "text-only";
  note: string;
  hits: SimilarHit[];
  excluded?: Excluded | null;
}

const HIDE = ["embedding"];

/** The text both search and embedding see: what broke, where, and whose API. Payload values become placeholders (#729). */
export function failureQuery(f: Pick<Failure, "message" | "fieldPath" | "vendor">): string {
  return shapeOnly([f.message, f.fieldPath, f.vendor].filter(Boolean).join(" "));
}

/** Runs each aggregate; while an index predates the pre-filter's fields, runs it unfiltered and drops ineligible rows here (#707). */
function guarded(store: FixStore, e: Eligibility | undefined, degraded: () => void): FixStore {
  if (!e) return store;
  return {
    aggregate: (p) => ({
      toArray: async () => {
        try {
          return await store.aggregate(p).toArray();
        } catch (err) {
          if (!isFilterNotIndexed(err)) throw err;
          degraded();
          return (await store.aggregate(withoutPreFilter(p)).toArray()).filter((d) => !ineligible(d, e));
        }
      },
    }),
  };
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

/** A past fix the pre-filter kept out, with why (#707): the UI greys it out to show the filter working. */
export interface Excluded { fixId: string; workflowId?: string; summary?: string; workspaceId?: string; vendor?: string; reason: string }

type SimilarDeps = { fixes: FixStore; embedder: Embedder; limit?: number; weights?: Weights; eligible?: Eligibility };

/** The Atlas Search half of the query: the failure's text, its exact tokens boosted. */
function lexicalFor(failure: Pick<Failure, "message" | "fieldPath" | "vendor">, limit: number): LexicalQuery {
  const text = failureQuery(failure);
  const tokens = [...new Set([...(failure.fieldPath ? [failure.fieldPath] : []), ...exactTokens(text)])];
  return { index: FIXES_SEARCH_INDEX.name!, text, textPaths: ["searchText", "summary"], tokens, tokenPaths: ["searchText"], limit };
}

/** One ineligible candidate: the best unfiltered text hit the pre-filter rejects, else any ineligible fix. Never throws. */
export async function findExcluded(failure: Pick<Failure, "message" | "fieldPath" | "vendor">, fixes: FixStore, e: Eligibility): Promise<Excluded | null> {
  const hide = { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) };
  const pick = (docs: Document[]) => docs.map((d) => [d, ineligible(d, e)] as const).find(([, why]) => why);
  try {
    const found = pick(await fixes.aggregate([...lexicalPipeline(lexicalFor(failure, 5)), hide]).toArray())
      ?? pick(await fixes.aggregate([{ $match: { $nor: [eligibleMql(e)] } }, { $limit: 1 }, hide]).toArray());
    if (!found) return null;
    const [d, reason] = found as [Fix, string];
    return { fixId: d._id, workflowId: d.workflowId, summary: d.summary, ...(d.workspaceId && { workspaceId: d.workspaceId }), ...(d.vendor && { vendor: d.vendor }), reason };
  } catch {
    return null;
  }
}

/** The memory lookup; with `eligible`, also one excluded candidate, kept on the result and the recorded query (#707). */
export async function similar(failure: Pick<Failure, "message" | "fieldPath" | "vendor">, deps: SimilarDeps): Promise<SimilarResult> {
  if (!deps.eligible) return hybrid(failure, deps);
  const [res, excluded] = await Promise.all([hybrid(failure, deps), findExcluded(failure, deps.fixes, deps.eligible)]);
  for (const h of res.hits) if (h.query) h.query.excluded = excluded;
  return { ...res, excluded };
}

async function hybrid(failure: Pick<Failure, "message" | "fieldPath" | "vendor">, deps: SimilarDeps): Promise<SimilarResult> {
  const limit = deps.limit ?? 5;
  const e = deps.eligible;
  let late = false;
  const fixes = guarded(deps.fixes, e, () => (late = true));
  const said = (note: string) => (late ? `${note} The index is still taking the eligibility fields, so ineligible fixes were dropped after the search.` : note);
  const weights = deps.weights ?? DEFAULT_WEIGHTS;
  const lexical: LexicalQuery = { ...lexicalFor(failure, limit * 2), ...(e && { filter: eligibleSearch(e) }) };
  const { text } = lexical;
  // Voyage down or slow must not break the memory step on stage: exact tokens still find the fix.
  const vector = await deps.embedder.embed([text], "query").then(([v]) => v, (err: unknown) => err as Error);
  if (!Array.isArray(vector)) {
    const pipeline = [...lexicalPipeline(lexical), { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) }];
    const docs = await fixes.aggregate(pipeline).toArray();
    const hits = docs.slice(0, limit).map((doc, i) => {
      const details = scoreDetails({ ranks: { lexical: i + 1 }, fused: i + 1 }, weights);
      return { fix: doc as Fix, score: details.value, fused: i + 1, ranks: details.ranks, label: details.label, scoreDetails: details };
    });
    const note = said(`Embeddings unavailable (${(vector?.message ?? "no vector").slice(0, 120)}); matched on Atlas Search alone.`);
    return { method: "text-only", note, hits: record(hits, { method: "text-only", note, text }, { lexical: pipeline }) };
  }
  const semantic: SemanticQuery = { index: FIXES_VECTOR_INDEX.name!, path: "embedding", vector, limit: limit * 2, ...(e && { filter: eligibleMql(e) }) };

  try {
    const pipeline = rankFusionPipeline(lexical, semantic, limit, HIDE, weights);
    const docs = await fixes.aggregate(pipeline).toArray();
    const hits = docs.map(({ _score, _scoreDetails, ...fix }, i) => {
      const ranks = ranksFromScoreDetails(_scoreDetails);
      const details = scoreDetails({ ranks, fused: i + 1 }, weights);
      return { fix: fix as Fix, score: Number(_score ?? 0), fused: i + 1, ranks, label: details.label, scoreDetails: details };
    });
    const note = said("Fused on Atlas by $rankFusion (MongoDB 8.0+): Atlas Search with the field path boosted, Vector Search on the symptom.");
    return { method: "rankFusion", note, hits: record(newestOnTies(hits, weights), { method: "rankFusion", note, text }, { rankFusion: pipeline }, semantic) };
  } catch (err) {
    if (!isRankFusionUnavailable(err)) throw err;
  }

  const hide = { $project: Object.fromEntries(HIDE.map((f) => [f, 0])) };
  const ran = { lexical: [...lexicalPipeline(lexical), hide], semantic: [...semanticPipeline(semantic), hide] };
  const [lex, sem] = await Promise.allSettled([fixes.aggregate(ran.lexical).toArray(), fixes.aggregate(ran.semantic).toArray()]);
  if (lex.status === "rejected") throw lex.reason;
  // A vector index still building (or missing) must not hide the exact-token match.
  const vectorOk = sem.status === "fulfilled";
  const hits = fuse({ lexical: lex.value, semantic: vectorOk ? sem.value : [] }, (d) => String(d._id), weights)
    .slice(0, limit)
    .map((r) => ({ fix: r.doc as Fix, score: r.score, fused: r.fused, ranks: r.ranks, label: explain(r), scoreDetails: scoreDetails(r, weights) }));
  const note = said(vectorOk
    ? "$rankFusion unavailable here; ran Atlas Search and Vector Search, fused in the app (RRF, k = 60)."
    : `$rankFusion unavailable and Vector Search failed (${String((sem.reason as Error)?.message ?? sem.reason).slice(0, 120)}); matched on Atlas Search alone.`);
  const method = vectorOk ? "app-rrf" : "text-only";
  return { method, note, hits: record(newestOnTies(hits, weights), { method, note, text }, ran, semantic) };
}

/** The explain record (#667): the query, the top 3 with both pipelines' scores, and what Claude is sent. */
export interface MemoryRecord extends MemoryQuery {
  top: { fixId: string; workflowId?: string; summary: string; score: number; fused: number; label: string; pipelines: ScoreDetails["pipelines"] }[];
  sentToClaude: string;
}

/**
 * One `matches` document per hit, so the "matched" stage fires live over the change stream (#161).
 * The best one also carries `memory`, the record GET /api/incidents/:id/memory serves (#667).
 */
export function toMatches(hits: SimilarHit[], on: { investigationId: string; failureId?: string; changeId?: string; now?: Date }): (Match & { memory?: MemoryRecord })[] {
  const createdAt = on.now ?? new Date();
  const query = hits[0]?.query;
  const memory: MemoryRecord | undefined = query && {
    ...query, sentToClaude: memoryContext(hits.map((h) => h.fix)),
    top: hits.slice(0, 3).map((h) => ({ fixId: h.fix._id, workflowId: h.fix.workflowId, summary: h.fix.summary, score: h.score, fused: h.fused, label: h.label, pipelines: h.scoreDetails.pipelines })),
  };
  return hits.map((h, i) => ({
    ...MatchSchema.parse({
      _id: `match-${on.investigationId}-${h.fix._id}`, ...(on.failureId && { failureId: on.failureId }), ...(on.changeId && { changeId: on.changeId }),
      fixId: h.fix._id, workflowId: h.fix.workflowId, label: h.label, ranks: h.ranks, fused: h.fused, score: h.score, createdAt,
    }),
    ...(i === 0 && memory ? { memory } : {}),
  }));
}
