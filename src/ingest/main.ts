/**
 * Lane 1 end to end: import the recorded Make and Zapier workflows, then pull failed n8n
 * executions into `runs` and `failures`. Live when N8N_URL and N8N_API_KEY are set,
 * otherwise offline from fixtures/n8n (execution 6214 of the demo workflow).
 *
 *   node src/ingest/main.ts          # once
 *   node src/ingest/main.ts --watch  # poll every 15 s
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Db } from "mongodb";
import { FakeN8n } from "../adapters/fakes.ts";
import { N8nRest, toExecution, type RawExecution } from "../adapters/n8n.ts";
import type { N8nAdapter } from "../adapters/types.ts";
import { connect, ensureIndexes } from "../core/db.ts";
import { importN8nWorkflows, loadRecordedWorkflows, upsertWorkflows } from "./importers.ts";
import { ingestN8nFailures, pollN8nFailures, type IngestResult } from "./service.ts";

export const FIXTURES = fileURLToPath(new URL("../../fixtures", import.meta.url));

/** The recorded n8n: the live demo workflow and its failed execution. */
export async function recordedN8n(dir = FIXTURES): Promise<FakeN8n> {
  const json = async (f: string) => JSON.parse(await readFile(`${dir}/n8n/${f}`, "utf8"));
  const execs = (await json("executions-error.json")).data as RawExecution[];
  return new FakeN8n([await json("workflow-3uYBw1cQvJGTzd5G.json")], execs.map(toExecution));
}

export function n8nFromEnv(env = process.env): N8nAdapter | undefined {
  return env.N8N_URL && env.N8N_API_KEY ? new N8nRest({ baseUrl: env.N8N_URL, apiKey: env.N8N_API_KEY }) : undefined;
}

/** One pass. n8n workflows Mend hasn't seen are imported for `client`, then ingested. */
export async function ingestOnce(db: Db, n8n: N8nAdapter, opts: { client?: string; fixtures?: string } = {}): Promise<IngestResult> {
  await upsertWorkflows(db, await loadRecordedWorkflows(opts.fixtures ?? FIXTURES));
  const first = await ingestN8nFailures(n8n, db);
  if (first.unknownWorkflow.length === 0) return first;
  await importN8nWorkflows(n8n, db, first.unknownWorkflow, opts.client ?? "Acme Gym");
  return ingestN8nFailures(n8n, db);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { client, db } = await connect();
  await ensureIndexes(db);
  const live = n8nFromEnv();
  const n8n = live ?? (await recordedN8n());
  const report = (r: IngestResult) =>
    console.log(`ingest (${live ? "live n8n" : "recorded"}): ${r.newRuns} new runs; ${r.failures.map((f) => `${f._id} ${f.fieldPath ?? "?"}: ${f.message}`).join("; ") || "no failures"}`);
  report(await ingestOnce(db, n8n));
  if (process.argv.includes("--watch")) pollN8nFailures(n8n, db, { onIngest: report });
  else await client.close();
}
