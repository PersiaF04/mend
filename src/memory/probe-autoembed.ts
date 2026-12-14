/**
 * Does Atlas automated embedding (`autoEmbed`, voyage-4) work on this cluster?
 * Creates a throwaway collection with an autoEmbed vector index, writes one doc,
 * and queries it by text. Mend never depends on this: similar() embeds via Voyage.
 *
 *   node src/memory/probe-autoembed.ts   (reads MONGODB_URI)
 */
import type { Db } from "mongodb";
import { connect } from "../core/db.ts";

export type ProbeStage = "create-index" | "index-ready" | "query" | "ok";
export interface ProbeResult {
  works: boolean;
  stage: ProbeStage;
  detail: string;
}

const INDEX = "probe_autoembed";

export async function probeAutoEmbed(db: Db, timeoutMs = 90_000): Promise<ProbeResult> {
  const coll = db.collection(`probe_autoembed_${Date.now()}`);
  const fail = (stage: ProbeStage, err: unknown): ProbeResult => ({ works: false, stage, detail: (err as Error).message ?? String(err) });
  try {
    await coll.insertOne({ text: "Stripe Basil removed invoice.subscription" });
    try {
      await coll.createSearchIndex({
        name: INDEX,
        type: "vectorSearch",
        definition: { fields: [{ type: "autoEmbed", modality: "text", path: "text", model: "voyage-4" }] },
      });
    } catch (err) {
      return fail("create-index", err);
    }
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const [idx] = await coll.listSearchIndexes(INDEX).toArray();
      if ((idx as { queryable?: boolean } | undefined)?.queryable) break;
      if ((idx as { status?: string } | undefined)?.status === "FAILED" || Date.now() > deadline) {
        return fail("index-ready", new Error(`index status ${(idx as { status?: string })?.status ?? "missing"}`));
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    try {
      const hits = await coll
        .aggregate([{ $vectorSearch: { index: INDEX, path: "text", query: { text: "subscription field removed" }, numCandidates: 10, limit: 1 } }])
        .toArray();
      if (!hits.length) return fail("query", new Error("query ran but returned nothing"));
    } catch (err) {
      return fail("query", err);
    }
    return { works: true, stage: "ok", detail: "autoEmbed index built and a text query matched" };
  } finally {
    await coll.drop().catch(() => undefined);
  }
}

if (import.meta.main) {
  const { client, db } = await connect();
  try {
    const r = await probeAutoEmbed(db);
    console.log(r.works ? `autoEmbed: works (${r.detail})` : `autoEmbed: not available, failed at ${r.stage}: ${r.detail}`);
  } finally {
    await client.close();
  }
}
