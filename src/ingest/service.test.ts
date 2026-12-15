import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeN8n } from "../adapters/fakes.ts";
import type { N8nExecution } from "../adapters/types.ts";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import type { Workflow } from "../core/types.ts";
import { ingestN8nFailures } from "./service.ts";

const wf: Workflow = {
  _id: "wf-acme-n8n-send-invoice",
  platform: "n8n",
  externalId: "3uYBw1cQvJGTzd5G",
  client: "Acme Gym",
  name: "Send invoice",
  version: 1,
  vendors: ["stripe"],
  fieldPaths: ["invoice.subscription"],
  nodes: [{ name: "Map invoice to deal", type: "n8n-nodes-base.set", vendor: "stripe", fieldPaths: ["invoice.subscription"] }],
};
const exec = (id: string, workflowId = wf.externalId): N8nExecution => ({
  id,
  workflowId,
  status: "error",
  startedAt: "2026-12-14T11:52:10.114Z",
  runData: { Webhook: [{ body: { data: { object: { id: "in_demo_0042" } } } }], "Fail: no subscription id": [] },
  error: { node: "Fail: no subscription id", message: "Renewal deal has no subscription id (invoice in_demo_0042)" },
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("ingests failed executions once, keyed on the execution id", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_ingest_${Date.now()}`);
  try {
    await ensureIndexes(db);
    const c = collections(db);
    await c.workflows.insertOne(wf);
    const n8n = new FakeN8n([], [exec("6214"), exec("9", "someone-else")]);

    const first = await ingestN8nFailures(n8n, db);
    assert.equal(first.newRuns, 1);
    assert.deepEqual(first.unknownWorkflow, ["someone-else"]);
    assert.equal(first.failures[0]!.fieldPath, "invoice.subscription");

    await c.failures.updateOne({ _id: "failure-n8n-6214" }, { $set: { embedding: [0.1] } });
    const again = await ingestN8nFailures(n8n, db);
    assert.equal(again.newRuns, 0);
    assert.equal(await c.runs.countDocuments({ _id: "run-n8n-6214" }), 1);
    const stored = await c.failures.findOne({ _id: "failure-n8n-6214" });
    assert.equal(stored?.runId, "run-n8n-6214");
    assert.deepEqual(stored?.embedding, [0.1], "re-ingest keeps fields other lanes wrote");
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});

test("#291: with the caller's workspace, another agency's workflow with the same n8n id is not matched", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_ingest_ws_${Date.now()}`);
  try {
    const c = collections(db);
    await c.workflows.insertMany([{ ...wf, workspaceId: "ws-a" }, { ...wf, _id: "wf-b-send-invoice", workspaceId: "ws-b" }]);
    const n8n = new FakeN8n([], [exec("7001")]);
    const r = await ingestN8nFailures(n8n, db, { workspaceId: "ws-b" });
    assert.deepEqual([r.failures[0]?.workflowId, r.failures[0]?.workspaceId], ["wf-b-send-invoice", "ws-b"]);
    assert.equal((await c.runs.findOne({ _id: "run-n8n-7001" }))?.workspaceId, "ws-b");
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
