import assert from "node:assert/strict";
import { test } from "node:test";
import type { Db } from "mongodb";
import { collections, connect, ensureIndexes } from "../../core/db.ts";
import type { Workflow } from "../../core/types.ts";
import { ingestWebhook, secretFor } from "./ingest.ts";
import { memoryNonceStore, sign } from "./verify.ts";

const secret = "test-secret-not-real";
const now = Date.UTC(2026, 11, 15, 20, 15);
let n = 0;
const signed = (rawBody: string) => {
  const ts = String(now / 1000);
  const nonce = `nonce-test-${++n}`;
  return { headers: { "x-mend-timestamp": ts, "x-mend-nonce": nonce, "x-mend-signature": sign(secret, ts, nonce, rawBody) }, rawBody };
};
const opts = () => ({ secret, nonces: memoryNonceStore(() => now), now });
const noDb = {} as Db; // refusals return before any query

test("each platform reads its own secret env name", () => {
  const env = { N8N_WEBHOOK_SECRET: "a", MAKE_WEBHOOK_SECRET: "b", ZAPIER_WEBHOOK_SECRET: "c" };
  assert.deepEqual((["n8n", "make", "zapier"] as const).map((p) => secretFor(p, env)), ["a", "b", "c"]);
});

test("refuses unsigned, unconfigured, non-JSON and unexpected bodies before touching the database", async () => {
  assert.equal((await ingestWebhook(noDb, "make", { headers: {}, rawBody: "{}" }, opts())).status, 401);
  assert.equal((await ingestWebhook(noDb, "make", signed("{}"), { ...opts(), secret: undefined })).status, 503);
  assert.deepEqual(await ingestWebhook(noDb, "make", signed("not json"), opts()), { status: 400, body: { stored: false, error: "body is not JSON" } });
  const r = await ingestWebhook(noDb, "zapier", signed(JSON.stringify({ zapId: "1" })), opts());
  assert.equal(r.status, 400);
  assert.ok(r.body.issues?.some((i) => i.startsWith("runId")));
});

const wf: Workflow = {
  _id: "wf-acme-make-renewal-reminder", platform: "make", externalId: "110534", client: "Acme Gym", name: "Renewal reminder",
  version: 1, vendors: ["stripe"], fieldPaths: ["invoice.subscription"], nodes: [{ name: "Stripe: Get invoice", type: "stripe:GetInvoice", vendor: "stripe", fieldPaths: ["invoice.subscription"] }],
};
const make = (executionId: string, scenarioId = wf.externalId) =>
  JSON.stringify({ scenarioId, executionId, error: { module: "Stripe: Get invoice", message: "Renewal has no subscription id" } });

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("stores a signed Make failure once, and skips unknown scenarios with a 202", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_webhook_${Date.now()}`);
  try {
    await ensureIndexes(db);
    const c = collections(db);
    await c.workflows.insertOne(wf);
    const o = opts();
    const first = await ingestWebhook(db, "make", signed(make("e1")), o);
    assert.deepEqual(first, { status: 202, body: { stored: true, runId: "run-make-e1", failureId: "failure-make-e1", duplicate: false } });
    const again = await ingestWebhook(db, "make", signed(make("e1")), o);
    assert.equal(again.body.duplicate, true);
    assert.equal(await c.runs.countDocuments({ _id: "run-make-e1" }), 1);
    const failure = await c.failures.findOne({ _id: "failure-make-e1" });
    assert.equal(failure?.client, "Acme Gym");
    assert.equal(failure?.node, "Stripe: Get invoice");
    assert.deepEqual(await ingestWebhook(db, "make", signed(make("e2", "999")), o), { status: 202, body: { stored: false, unknownWorkflow: "999" } });
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
