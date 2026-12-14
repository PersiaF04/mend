/**
 * `node src/memory/eval/run.ts`: prints the recall table for docs/MEMORY-EVAL.md.
 * Uses Voyage (voyage-3.5 via the Atlas Model API) when VOYAGE_API_KEY is set,
 * otherwise lane 0's deterministic FakeVoyage.
 */
import { FakeVoyage } from "../../adapters/fakes.ts";
import { voyageFromEnv } from "../../adapters/voyage.ts";
import { EVAL_CASES, EVAL_FIXES } from "./cases.ts";
import { rankAll, recall, tune } from "./harness.ts";

const voyage = voyageFromEnv();
const embedder = voyage ?? new FakeVoyage();
const rankings = await rankAll(EVAL_CASES, EVAL_FIXES, embedder);
const { rows, best } = tune(EVAL_CASES, rankings);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const subset = (path: boolean) => EVAL_CASES.map((c, i) => [c, rankings[i]!] as const).filter(([c]) => c.path === path);

console.log(`Embedder: ${voyage ? "voyage-3.5" : "FakeVoyage (token hashing)"}, ${EVAL_CASES.length} pairs, ${EVAL_FIXES.length} fixes in memory\n`);
console.log("| Pipeline | recall@1 | recall@3 | with field path @1 | no field path @1 |\n|---|---|---|---|---|");
for (const [name, method, w] of [["Text only (Atlas Search)", "text", undefined], ["Vector only (Vector Search)", "vector", undefined], ["Fused 1:1", "fused", { lexical: 1, semantic: 1 }], [`Fused ${best.weights.lexical}:1 (tuned)`, "fused", best.weights]] as const) {
  const all = recall(EVAL_CASES, rankings, method, w);
  const [p, np] = [true, false].map((x) => { const s = subset(x); return recall(s.map(([c]) => c), s.map(([, r]) => r), method, w); });
  console.log(`| ${name} | ${pct(all.at1)} | ${pct(all.at3)} | ${pct(p!.at1)} | ${pct(np!.at1)} |`);
}
console.log("\n| lexical : semantic | recall@1 | recall@3 |\n|---|---|---|");
for (const r of rows) console.log(`| ${r.weights.lexical} : 1 | ${pct(r.at1)} | ${pct(r.at3)} |`);
