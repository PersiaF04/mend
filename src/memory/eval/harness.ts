/**
 * Recall@1 and recall@3 of the fix memory for text only, vector only and fused (RRF),
 * offline. Text ranking is BM25 shaped like our Atlas Search query (standard-analysed
 * `searchText` + `summary`, exact tokens boosted ×2); vector ranking is cosine over the
 * embedder's vectors. Each list is cut at `limit * 2` like similar() before fusing.
 */
import type { Fix } from "../../core/types.ts";
import { exactTokens } from "../pipelines.ts";
import { fuse, type Weights } from "../rrf.ts";
import { failureQuery, type Embedder } from "../similar.ts";
import { evalFailure, type EvalCase } from "./cases.ts";

type Doc = Pick<Fix, "_id" | "summary" | "searchText">;
export type Method = "text" | "vector" | "fused";
export interface Recall { at1: number; at3: number }

/** Lucene's standard tokenizer keeps `invoice.subscription` and `customer_id` whole. */
export const analyse = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}_]+(?:[.'][\p{L}\p{N}_]+)*/gu) ?? [];

function bm25(docs: string[][], query: string[]): number[] {
  const n = docs.length, avg = docs.reduce((a, d) => a + d.length, 0) / n, k1 = 1.2, b = 0.75;
  return docs.map((d) => query.reduce((score, t) => {
    const tf = d.filter((x) => x === t).length;
    if (!tf) return score;
    const df = docs.filter((x) => x.includes(t)).length;
    return score + Math.log(1 + (n - df + 0.5) / (df + 0.5)) * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / avg)));
  }, 0));
}

const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b) || 1);
const order = (docs: Doc[], scores: number[]) =>
  docs.map((d, i) => ({ d, s: scores[i]! })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).map((x) => x.d);

export interface Rankings { text: Doc[]; vector: Doc[] }

/** Both rankings for every case, embedding the memory and all queries in one batch each. */
export async function rankAll(cases: EvalCase[], docs: Doc[], embedder: Embedder, limit = 5): Promise<Rankings[]> {
  const searchText = docs.map((d) => analyse(d.searchText)), summary = docs.map((d) => analyse(d.summary));
  const queries = cases.map((c) => failureQuery(evalFailure(c)));
  const [docVecs, queryVecs] = [await embedder.embed(docs.map((d) => d.searchText), "document"), await embedder.embed(queries, "query")];
  return cases.map((c, i) => {
    const f = evalFailure(c), q = analyse(queries[i]!);
    const tokens = [...new Set([...(f.fieldPath ? [f.fieldPath] : []), ...exactTokens(queries[i]!)])].flatMap(analyse);
    const [a, s, t] = [bm25(searchText, q), bm25(summary, q), bm25(searchText, tokens)];
    const text = order(docs, a.map((x, j) => x + s[j]! + 2 * t[j]!)).slice(0, limit * 2);
    const vector = order(docs, docVecs.map((v) => cosine(queryVecs[i]!, v))).slice(0, limit * 2);
    return { text, vector };
  });
}

export function ranked(r: Rankings, method: Method, weights: Weights): Doc[] {
  if (method !== "fused") return r[method];
  return fuse({ lexical: r.text, semantic: r.vector }, (d) => d._id, weights).map((h) => h.doc);
}

export function recall(cases: EvalCase[], rankings: Rankings[], method: Method, weights: Weights = { lexical: 1, semantic: 1 }): Recall {
  const pos = cases.map((c, i) => ranked(rankings[i]!, method, weights).findIndex((d) => d._id === `fix-${c.id}`));
  const at = (k: number) => pos.filter((p) => p >= 0 && p < k).length / cases.length;
  return { at1: at(1), at3: at(3) };
}

/** Grid search over the lexical:semantic weight ratio; best recall@1, then recall@3, then closest to 1:1. */
export function tune(cases: EvalCase[], rankings: Rankings[], grid = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]) {
  const rows = grid.map((lexical) => ({ weights: { lexical, semantic: 1 }, ...recall(cases, rankings, "fused", { lexical, semantic: 1 }) }));
  const best = [...rows].sort((a, b) => b.at1 - a.at1 || b.at3 - a.at3 || Math.abs(Math.log(a.weights.lexical)) - Math.abs(Math.log(b.weights.lexical)))[0]!;
  return { rows, best };
}
