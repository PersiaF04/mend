/**
 * npm run bench:queries — p95 of every hot query on the seeded database (#440).
 * Run `npm run seed` first. Each query runs `BENCH_RUNS` times (default 200) after
 * 10 warm-ups; it prints the markdown table docs/PERFORMANCE.md keeps, with the
 * index each query's winning plan used. Reads only; it never writes.
 */
import type { Document, FindCursor } from "mongodb";
import { COLLECTIONS, connect, PRODUCT } from "../src/core/db.ts";
import { winningStages } from "../src/core/explain.ts";
import { DEMO_N8N_ID, DEMO_WORKFLOW_ID } from "../src/core/fixtures.ts";
import { DEMO_WORKSPACE_ID as WS } from "../src/product/demo.ts";

const RUNS = Number(process.env.BENCH_RUNS ?? 200);
const { client, db } = await connect(undefined, process.env.MONGODB_DB ?? "mend");
const c = (name: string) => db.collection<Document>(name);
const now = new Date();
const change = (await c(COLLECTIONS.impacts).findOne({}, { projection: { changeId: 1 } }))?.changeId ?? "none";
const proof = (await c(COLLECTIONS.approvals).findOne({}, { projection: { proofId: 1 } }))?.proofId ?? "none";

const QUERIES: Array<[label: string, make: () => FindCursor<Document>]> = [
  ["impacts of one change, by detectedAt", () => c(COLLECTIONS.impacts).find({ changeId: change }).sort({ detectedAt: 1, _id: 1 })],
  ["latest approval on a proof", () => c(COLLECTIONS.approvals).find({ proofId: proof }).sort({ decidedAt: -1 }).limit(1)],
  ["approvals, newest first", () => c(COLLECTIONS.approvals).find({}).sort({ decidedAt: -1 })],
  ["n8n execution → workflow (ingest)", () => c(COLLECTIONS.workflows).find({ platform: "n8n", externalId: DEMO_N8N_ID })],
  ["runs of a workflow, last 5", () => c(COLLECTIONS.runs).find({ workflowId: DEMO_WORKFLOW_ID }).sort({ startedAt: -1 }).limit(5)],
  ["a workspace's clients by name", () => c(PRODUCT.clients).find({ workspaceId: WS }).sort({ name: 1 }).limit(500)],
  ["audit log, first page", () => c(PRODUCT.audit).find({ workspaceId: WS }).sort({ at: -1, _id: -1 }).limit(51)],
  ["open invites", () => c(PRODUCT.invites).find({ workspaceId: WS, acceptedBy: { $exists: false }, expiresAt: { $gt: now } }).sort({ expiresAt: -1 }).limit(100)],
];

/** The index names in the winning plan, or the problem stage when there is none. */
function indexesUsed(explain: unknown): string {
  const names = new Set<string>();
  JSON.stringify(explain, (k, v) => (k === "indexName" && typeof v === "string" && names.add(v), v));
  const stages = winningStages(explain);
  return names.size ? [...names].join(", ") : stages.includes("COLLSCAN") ? "**COLLSCAN**" : stages.join(" > ");
}

try {
  console.log(`| Query | Index | p50 ms | p95 ms |\n|---|---|---|---|`);
  for (const [label, make] of QUERIES) {
    for (let i = 0; i < 10; i++) await make().toArray();
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      await make().toArray();
      ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    const at = (q: number) => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))]!.toFixed(1);
    console.log(`| ${label} | ${indexesUsed(await make().explain("queryPlanner"))} | ${at(0.5)} | ${at(0.95)} |`);
  }
  console.log(`\n${RUNS} runs each on ${db.databaseName}, ${now.toISOString()}.`);
} finally {
  await client.close();
}
