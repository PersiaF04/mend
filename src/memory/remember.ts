/**
 * rememberFix(fix): the memory flywheel. An approved fix is embedded and written to
 * `fixes`, and we wait until both search indexes return it (Atlas Search is eventually
 * consistent), so the next similar break is guaranteed to match it.
 */
import type { Collection } from "mongodb";
import { FIXES_SEARCH_INDEX, FIXES_VECTOR_INDEX } from "../core/db.ts";
import type { Fix } from "../core/types.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import type { Embedder } from "./similar.ts";
import { shapeOnly } from "./shape.ts";

export interface RememberOptions {
  fixes: Collection<Fix>;
  embedder: Embedder;
  timeoutMs?: number;
  intervalMs?: number;
}

export async function rememberFix(
  fix: Omit<Fix, "embedding">,
  opts: RememberOptions,
): Promise<{ fix: Fix; waitedMs: number }> {
  // The guard at the one write into memory (#729): only the shape of a break is embedded and stored, never payload values.
  const searchText = shapeOnly(fix.searchText);
  const [embedding] = await opts.embedder.embed([searchText], "document");
  // Only approved fixes are remembered; stamp what the eligibility pre-filter checks (#707). Unstamped is the demo's (#291).
  const stored: Fix = { ...fix, searchText, workspaceId: fix.workspaceId ?? DEMO_WORKSPACE_ID, approved: true, rolledBack: false, memory: "procedural", embedding: embedding! };
  await opts.fixes.insertOne(stored);
  const waitedMs = await waitUntilSearchable(stored, opts);
  return { fix: stored, waitedMs };
}

/** Polls Atlas Search and Vector Search until each returns the fix; throws on timeout. */
export async function waitUntilSearchable(
  fix: Pick<Fix, "_id" | "searchText" | "embedding">,
  { fixes, timeoutMs = 30_000, intervalMs = 500 }: Pick<RememberOptions, "fixes" | "timeoutMs" | "intervalMs">,
): Promise<number> {
  const started = Date.now();
  const match = { $match: { _id: fix._id } };
  const lexical = [{ $search: { index: FIXES_SEARCH_INDEX.name, text: { query: fix.searchText, path: "searchText" } } }, match];
  const semantic = [
    { $vectorSearch: { index: FIXES_VECTOR_INDEX.name, path: "embedding", queryVector: fix.embedding, numCandidates: 100, limit: 10 } },
    match,
  ];
  const found = { lexical: false, semantic: false };
  for (;;) {
    if (!found.lexical) found.lexical = (await fixes.aggregate(lexical).toArray()).length > 0;
    if (!found.semantic) found.semantic = (await fixes.aggregate(semantic).toArray()).length > 0;
    const waited = Date.now() - started;
    if (found.lexical && found.semantic) return waited;
    if (waited >= timeoutMs) {
      const missing = Object.entries(found).filter(([, ok]) => !ok).map(([k]) => k).join(" and ");
      throw new Error(`fix ${fix._id} not searchable (${missing}) after ${timeoutMs} ms`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
