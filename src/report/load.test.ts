import { test } from "node:test";
import assert from "node:assert/strict";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import { loadReportData } from "./load.ts";
import { buildReport } from "./report.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("loads a client's documents from Mongo into the report", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_report_${Date.now()}`);
  try {
    await ensureIndexes(db);
    const c = collections(db);
    const wf = (id: string, who: string) => ({ _id: id, platform: "n8n" as const, externalId: id, client: who, name: id, version: 1, vendors: [], fieldPaths: [], nodes: [] });
    await c.workflows.insertMany([wf("wf-a", "Acme Gym"), wf("wf-b", "Basil Bakery")]);
    const at = new Date(Date.UTC(2026, 11, 1));
    await c.runs.insertMany([
      { _id: "r1", workflowId: "wf-a", client: "Acme Gym", platform: "n8n", startedAt: at, status: "success", steps: [{ node: "x", input: {}, output: {} }] },
      { _id: "r2", workflowId: "wf-b", client: "Basil Bakery", platform: "n8n", startedAt: at, status: "success", steps: [] },
    ]);
    const data = await loadReportData(db, "Acme Gym");
    assert.deepEqual(data.workflows.map((w) => w._id), ["wf-a"]);
    assert.equal(data.runs.length, 1);
    const r = buildReport(data, "Acme Gym");
    assert.equal(r.runsWatched, 1);
    assert.deepEqual(r.from, at);
    assert.equal(buildReport(await loadReportData(db)).workflowsWatched, 2);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
