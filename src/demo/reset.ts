/**
 * The stage reset (#351): puts the demo workspace back to the exact pre-show state in
 * seconds. It never touches another workspace: it clears only docs tagged with the demo
 * workspace, or untagged (the demo pipeline doesn't tag its writes yet, #291), then
 * restores lane 0's fixtures tagged with the demo workspace. Safe to run any number of times.
 */
import type { Db } from "mongodb";
import type { EmbeddingAdapter } from "../adapters/types.ts";
import { COLLECTIONS, collections, ensureIndexes } from "../core/db.ts";
import { generateFixtures } from "../core/fixtures-runs.ts";
import { assertShapeOnly } from "../memory/shape.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { demoRuns } from "./history.ts";
import { seedDemoProduct } from "../product/seed.ts";

/** Docs the reset may delete: the demo workspace's, or untagged demo-path writes. */
export const DEMO_SCOPE = { $or: [{ workspaceId: DEMO_WORKSPACE_ID }, { workspaceId: { $exists: false } }] };

/** Pipeline output the show writes; all of it goes on a reset. */
export const SHOW_OUTPUT = [COLLECTIONS.impacts, COLLECTIONS.failures, COLLECTIONS.investigations, COLLECTIONS.proofs, COLLECTIONS.approvals] as const;

export interface ResetResult { workflows: number; runs: number; fixes: number; cleared: number; searchable: boolean; ms: number }

export function confirmed(argv: string[]): boolean {
  return argv.includes("--yes");
}

export async function resetDemo(db: Db, embedder: Pick<EmbeddingAdapter, "embed">, opts: { searchWaitMs?: number; now?: () => number } = {}): Promise<ResetResult> {
  const now = opts.now ?? Date.now;
  const started = now();
  const { search } = await ensureIndexes(db);
  const f = generateFixtures();
  for (const x of f.fixes) assertShapeOnly(x.searchText, `${x._id} searchText`); // seeded memory embeds shape only (#729)
  const tag = <T extends object>(d: T) => ({ ...d, workspaceId: DEMO_WORKSPACE_ID });
  const c = collections(db);
  const wfIds = f.workflows.map((w) => w._id);
  const fixIds = f.fixes.map((x) => x._id);

  // Reuse the stored embeddings when the seeded text is unchanged: no Voyage call, so a reset works with Voyage down.
  const stored = new Map((await c.fixes.find({ _id: { $in: fixIds } }).toArray()).map((x) => [x._id, x]));
  const stale = f.fixes.filter((x) => stored.get(x._id)?.searchText !== x.searchText || !stored.get(x._id)?.embedding?.length);
  const fresh = stale.length ? await embedder.embed(stale.map((x) => x.searchText), "document") : [];
  const vec = new Map(stale.map((x, i) => [x._id, fresh[i]]));
  const fixes = f.fixes.map((x) => tag({ ...x, embedding: vec.get(x._id) ?? stored.get(x._id)!.embedding }));

  const cleared = await Promise.all([
    ...SHOW_OUTPUT.map((name) => db.collection(name).deleteMany(DEMO_SCOPE)),
    c.fixes.deleteMany({ ...DEMO_SCOPE, _id: { $nin: fixIds } }), // learned on stage by the flywheel
    c.workflows.deleteMany({ ...DEMO_SCOPE, _id: { $nin: wfIds } }),
    c.vendorChanges.deleteMany({ ...DEMO_SCOPE, _id: { $nin: f.vendorChanges.map((v) => v._id) } }),
    // `runs` is time-series and doesn't enforce unique _id: delete by the meta field, then insert.
    c.runs.deleteMany({ workflowId: { $in: wfIds } }),
  ]);
  const upsert = <T extends { _id: string }>(docs: T[]) => docs.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } }));
  await Promise.all([
    c.workflows.bulkWrite(upsert(f.workflows.map(tag))),
    c.vendorChanges.bulkWrite(upsert(f.vendorChanges.map(tag))),
    c.fixes.bulkWrite(upsert(fixes)),
    c.runs.insertMany(demoRuns(new Date(started))), // relative to now, with posted text, labelled as example data (#705, #723)
  ]);
  await seedDemoProduct(db);
  const searchable = search && (await untilSearchable(db, fixIds.length, opts.searchWaitMs ?? 6_000));
  const sum = cleared.reduce((n, r) => n + r.deletedCount, 0);
  return { workflows: f.workflows.length, runs: f.runs.length, fixes: fixes.length, cleared: sum, searchable, ms: now() - started };
}

let seeding: Promise<unknown> | undefined;

/**
 * Demo sign-in on a fresh Atlas (#640): when the demo workspace has no workflows yet,
 * run the stage reset once so the visitor lands on real clients, automations, runs and
 * the Stripe change. A seeded workspace is left alone, so a sign-in never undoes a show.
 */
export async function ensureDemoPipeline(db: Db, embedder: Pick<EmbeddingAdapter, "embed">): Promise<boolean> {
  if (await collections(db).workflows.countDocuments(DEMO_SCOPE, { limit: 1 })) return false;
  seeding ??= resetDemo(db, embedder, { searchWaitMs: 0 }).finally(() => (seeding = undefined));
  await seeding;
  return true;
}

/** Polls Atlas Search until every seeded fix is returned, so the warm-up query never hits INITIAL_SYNC. */
async function untilSearchable(db: Db, want: number, waitMs: number): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  const q = [{ $search: { index: "fixes_search", exists: { path: "searchText" } } }, { $match: { workspaceId: DEMO_WORKSPACE_ID } }, { $count: "n" }];
  while (Date.now() < deadline) {
    const [r] = await db.collection(COLLECTIONS.fixes).aggregate<{ n: number }>(q).toArray().catch(() => []);
    if ((r?.n ?? 0) >= want) return true;
    await new Promise((ok) => setTimeout(ok, 300));
  }
  return false;
}
