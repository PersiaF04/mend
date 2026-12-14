import { test } from "node:test";
import assert from "node:assert/strict";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import { N8nRest } from "../adapters/n8n.ts";
import { ingestOnce, n8nFromEnv, recordedN8n } from "./main.ts";

test("n8n comes from the environment only when both URL and key are set", () => {
  assert.equal(n8nFromEnv({ N8N_URL: "https://x.test" }), undefined);
  assert.ok(n8nFromEnv({ N8N_URL: "https://x.test", N8N_API_KEY: "k" }) instanceof N8nRest);
});

const uri = process.env.MONGODB_TEST_URI;
test("offline, an empty database ends up with the demo failure and 6 workflows", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_main_${Date.now()}`);
  try {
    await ensureIndexes(db);
    const result = await ingestOnce(db, await recordedN8n());
    assert.equal(result.newRuns, 1);
    const [failure] = result.failures;
    assert.equal(failure?.fieldPath, "invoice.subscription");
    assert.equal(failure?.message, "Renewal deal has no subscription id (invoice in_demo_0042)");
    const c = collections(db);
    const n8nWf = await c.workflows.findOne({ platform: "n8n", externalId: "3uYBw1cQvJGTzd5G" });
    assert.equal(n8nWf?.client, "Acme Gym");
    assert.deepEqual(n8nWf?.fieldPaths, ["invoice.amount_paid", "invoice.id", "invoice.subscription"]);
    assert.equal(await c.workflows.countDocuments({ fieldPaths: "invoice.subscription" }), 6);
    assert.equal((await c.runs.findOne({ _id: "run-n8n-6214" }))?.vendorApiVersion, "2025-03-31.basil");
    assert.equal((await ingestOnce(db, await recordedN8n())).newRuns, 0, "idempotent");
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
