/**
 * Loads the demo world into Mongo: ensureIndexes, clear every Mend collection (a demo reset;
 * `runs` is time-series and doesn't enforce unique `_id`, so re-inserting would duplicate),
 * then insert workflows, runs, the Basil change and the 2 past fixes with embeddings.
 */
import type { Db } from "mongodb";
import type { EmbeddingAdapter } from "../adapters/types.ts";
import { COLLECTIONS, FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX, collections, ensureIndexes, waitForSearchIndexes } from "./db.ts";
import { COLLECTIONS, collections, ensureIndexes } from "./db.ts";
import { generateFixtures } from "./fixtures-runs.ts";

/** What seeding needs from an embedder; src/adapters' EmbeddingAdapter satisfies it (core imports no adapter). */
export interface SeedEmbedder {
  embed(texts: string[], inputType?: "document" | "query"): Promise<number[][]>;
}

export async function seed(db: Db, embedder: SeedEmbedder) {
  const indexes = await ensureIndexes(db);
  for (const name of Object.values(COLLECTIONS)) await db.collection(name).deleteMany({});
  const f = generateFixtures();
  const vectors = await embedder.embed(f.fixes.map((x) => x.searchText), "document");
  const fixes = f.fixes.map((x, i) => ({ ...x, embedding: vectors[i] }));
  const c = collections(db);
  await c.workflows.insertMany(f.workflows);
  await c.runs.insertMany(f.runs);
  await c.vendorChanges.insertMany(f.vendorChanges);
  await c.fixes.insertMany(fixes);
  if (indexes.search) await untilSearchable(db, fixes.length, fixes[0]!.embedding!);
  return { search: indexes.search, workflows: f.workflows.length, runs: f.runs.length, fixes: fixes.length };
}

/**
 * A fresh seed is searched seconds later (the stage warm-up, the e2e): wait until both
 * search indexes are queryable and return every seeded fix, not just exist.
 */
export async function untilSearchable(db: Db, count: number, vector: number[], timeoutMs = 120_000): Promise<void> {
  await waitForSearchIndexes(db, timeoutMs);
  const fixes = collections(db).fixes;
  const lexical = [{ $search: { index: FIXES_SEARCH_INDEX.name, exists: { path: "searchText" } } }, { $count: "n" }];
  const semantic = [{ $vectorSearch: { index: FIXES_VECTOR_INDEX.name, path: "embedding", queryVector: vector, numCandidates: 100, limit: count } }, { $count: "n" }];
  const seen = async (p: object[]) => ((await fixes.aggregate<{ n: number }>(p).toArray())[0]?.n ?? 0) >= count;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if ((await seen(lexical)) && (await seen(semantic))) return;
    } catch (err) {
      if (!/INITIAL_SYNC|not.*queryable|NOT_STARTED|PENDING/i.test((err as Error).message)) throw err;
    }
    if (Date.now() > deadline) throw new Error(`seeded fixes not searchable after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
