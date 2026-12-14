/**
 * Reciprocal rank fusion, the same maths `$rankFusion` uses (k = 60), plus the
 * rank breakdown the UI shows: "lexical #1 · semantic #2 → fused #1".
 */
export const RRF_K = 60;

export type PipelineName = "lexical" | "semantic";

export interface Ranked<T> {
  doc: T;
  /** Fused RRF score, higher is better. */
  score: number;
  /** 1-based fused position. */
  fused: number;
  /** 1-based position in each input pipeline; absent when that pipeline missed it. */
  ranks: Partial<Record<PipelineName, number>>;
}

export type Weights = Record<PipelineName, number>;
export const DEFAULT_WEIGHTS: Weights = { lexical: 1, semantic: 1 };

/** Fuse two ranked lists in app code, keyed by `key(doc)`. */
export function fuse<T>(
  lists: Record<PipelineName, T[]>,
  key: (doc: T) => string,
  weights: Weights = DEFAULT_WEIGHTS,
): Ranked<T>[] {
  const byKey = new Map<string, Omit<Ranked<T>, "fused">>();
  for (const name of ["lexical", "semantic"] as const) {
    lists[name].forEach((doc, i) => {
      const k = key(doc);
      const entry = byKey.get(k) ?? { doc, score: 0, ranks: {} };
      if (entry.ranks[name] !== undefined) return; // duplicate inside one list
      entry.ranks[name] = i + 1;
      entry.score += weights[name] / (RRF_K + i + 1);
      byKey.set(k, entry);
    });
  }
  return [...byKey.values()]
    .sort((a, b) => b.score - a.score)
    .map((e, i) => ({ ...e, fused: i + 1 }));
}

/** One pipeline's part in a fused score: its rank, its weight and what it added. */
export interface PipelineDetail {
  pipeline: PipelineName;
  rank: number;
  weight: number;
  /** weight / (k + rank), the RRF term this pipeline added to the fused score. */
  contribution: number;
}

/** Why a fix matched, for the UI's Details panel; the same shape for `$rankFusion` and app RRF. */
export interface ScoreDetails {
  label: string;
  fused: number;
  ranks: Partial<Record<PipelineName, number>>;
  /** Fused score: the sum of the pipelines' contributions. */
  value: number;
  pipelines: PipelineDetail[];
}

export function scoreDetails(hit: Pick<Ranked<unknown>, "ranks" | "fused">, weights: Weights = DEFAULT_WEIGHTS): ScoreDetails {
  const pipelines = (["lexical", "semantic"] as const).flatMap((pipeline) => {
    const rank = hit.ranks[pipeline];
    return rank === undefined ? [] : [{ pipeline, rank, weight: weights[pipeline], contribution: weights[pipeline] / (RRF_K + rank) }];
  });
  const value = pipelines.reduce((s, p) => s + p.contribution, 0);
  return { label: explain(hit), fused: hit.fused, ranks: hit.ranks, value, pipelines };
}

/** "lexical #1 · semantic #2 → fused #1"; a pipeline that missed shows "—". */
export function explain(hit: Pick<Ranked<unknown>, "ranks" | "fused">): string {
  const r = (n?: number) => (n === undefined ? "—" : `#${n}`);
  return `lexical ${r(hit.ranks.lexical)} · semantic ${r(hit.ranks.semantic)} → fused #${hit.fused}`;
}
