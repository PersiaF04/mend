import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { VendorChangeSchema, type VendorChange } from "../core/types.ts";
import { BASIL } from "../core/fixtures-runs.ts";
import type { MemoryRecord } from "../memory/similar.ts";
import type { ApiStore } from "./app.ts";
import { enqueue } from "./jobs.ts";
import { memoryView } from "./memory-view.ts";
import { workspaceScope } from "./scope.ts";

/**
 * Changes the phone page and the e2e storyline can ship by id alone: lane 0's, the same
 * ones `npm run seed` writes (fixtures/vendorChanges.json). `chg-stripe-basil`, the id
 * the storyline and phone page ship, names lane 0's Basil change (#162).
 */
export const KNOWN_CHANGES: VendorChange[] = [BASIL, { ...BASIL, _id: "chg-stripe-basil" }];

/** A full change from a request body: the body's fields over the known change with the same id (or vendor and version). */
export function resolveChange(body: unknown, known: VendorChange[] = KNOWN_CHANGES): VendorChange {
  const b = (body && typeof body === "object" ? body : {}) as Partial<VendorChange>;
  const base = known.find((c) => c._id === b._id || (c.vendor === b.vendor && c.version === b.version));
  return VendorChangeSchema.parse({ ...base, ...b });
}

/**
 * The HTTP layer's view of Atlas. Shipping writes `vendor_changes`; locally the change
 * stream does the rest, and on Vercel (no watcher, #88) `onShip` runs after the write.
 */
export function mongoStore(db: Db, opts: { onShip?(change: VendorChange): Promise<void> } = {}): ApiStore {
  const c = collections(db);
  return {
    workflows: (ws) => c.workflows.find(workspaceScope(ws)).sort({ client: 1, platform: 1 }).toArray(),
    impacts: (filter = {}) =>
      c.impacts.find({ ...(filter.changeId ? { changeId: filter.changeId } : {}), ...workspaceScope(filter.ws) }).sort({ detectedAt: 1, _id: 1 }).toArray(),
    // vendor_changes has no workspace scope: the same vendor record serves every workspace.
    change: (id) => c.vendorChanges.findOne({ _id: id }),
    failure: (id, ws) => c.failures.findOne({ _id: id, ...workspaceScope(ws) }),
    proof: (id, ws) => c.proofs.findOne({ _id: id, ...workspaceScope(ws) }),
    async fix(id, ws) {
      // Pending first, as wire.ts approves it; the 1024-float embedding is never needed by the UI.
      const q = { _id: id, ...workspaceScope(ws) };
      const noEmbedding = { projection: { embedding: 0 } };
      return (await c.proposedFixes.findOne(q, noEmbedding)) ?? (await c.fixes.findOne(q, noEmbedding));
    },
    async memory(id, ws) {
      // Written by toMatches on the best match at match time: the real query, not a reconstruction (#667).
      const best = await c.matches.findOne(
        { $and: [{ $or: [{ changeId: id }, { failureId: id }] }, { fused: 1, memory: { $exists: true } }, workspaceScope(ws)] },
        { sort: { createdAt: -1 } },
      );
      const memory = (best as { memory?: MemoryRecord } | null)?.memory;
      if (!best || !memory) return null;
      return { incidentId: id, recordedAt: best.createdAt, ...memory, ...(await memoryView(db, best, memory)), excluded: memory.excluded ?? null, rankFusion: memory.method === "rankFusion" };
    },
    async shipChange(body) {
      const change = resolveChange(body);
      // The same vendor version under another id (e.g. seeded) would trip the unique index.
      await c.vendorChanges.deleteMany({ vendor: change.vendor, version: change.version, _id: { $ne: change._id } });
      // The job first: the change stream that fires on the write below claims it (#155).
      await enqueue(db, change._id);
      // Replace, not insert: re-shipping during rehearsals fires the stream again.
      await c.vendorChanges.replaceOne({ _id: change._id }, change, { upsert: true });
      await opts.onShip?.(change);
      return { id: change._id };
    },
    async ping() {
      await db.command({ ping: 1 });
    },
  };
}
