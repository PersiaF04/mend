/**
 * Loads the demo world into Mongo: ensureIndexes, clear every Mend collection (a demo reset;
 * `runs` is time-series and doesn't enforce unique `_id`, so re-inserting would duplicate),
 * then insert workflows, runs, the Basil change and the 2 past fixes with embeddings.
 */
import type { Db } from "mongodb";
import type { EmbeddingAdapter } from "../adapters/types.ts";
import { COLLECTIONS, collections, ensureIndexes } from "./db.ts";
import { generateFixtures } from "./fixtures-runs.ts";

export async function seed(db: Db, embedder: EmbeddingAdapter) {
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
  return { search: indexes.search, workflows: f.workflows.length, runs: f.runs.length, fixes: fixes.length };
}
