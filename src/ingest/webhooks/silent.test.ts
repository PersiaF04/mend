import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { n8nWebhook } from "../../server/ingest.ts";
import { liveChange, liveWorkflow } from "../../server/vendor.ts";
import { memoryNonceStore, sign } from "./verify.ts";

const WF = liveWorkflow({ id: "LiveDemo1", name: "Renewal alerts", nodes: [{ name: "Schedule", type: "n8n-nodes-base.scheduleTrigger" }, { name: "Post renewal alert", type: "n8n-nodes-base.slack" }] });

function fakeDb() {
  const runs: Record<string, unknown>[] = [];
  const failures = new Map<string, Record<string, unknown>>();
  const changes = [liveChange(new Date("2026-12-15T01:00:00Z"))];
  const col = (name: string) => ({
    findOne: async (q: Record<string, unknown>) =>
      name === "workflows" ? (q.externalId === WF.externalId ? WF : null) : name === "runs" ? (runs.find((r) => r._id === q._id) ?? null) : null,
    insertOne: async (d: Record<string, unknown>) => void runs.push(d),
    updateOne: async (q: { _id: string }, u: { $set: Record<string, unknown> }) => void failures.set(q._id, u.$set),
    find: () => ({ sort: () => ({ limit: () => ({ next: async () => changes[0] ?? null }) }) }),
  });
  return { db: { collection: col } as unknown as Db, runs, failures };
}

const report = (id: number, text: string, input: unknown) => ({
  execution: { id, status: "success" },
  workflow: { id: "LiveDemo1", name: "Renewal alerts" },
  node: "Post renewal alert",
  items: [{ input, output: { text } }],
});

async function serve() {
  const { db, runs, failures } = fakeDb();
  const broke: string[] = [];
  const hook = n8nWebhook({ db, env: { N8N_WEBHOOK_SECRET: "wh-s3cret" }, log: () => {}, nonces: memoryNonceStore(), onBreak: async (c) => void broke.push(c._id) });
  const server = createServer(async (req, res) => void ((await hook(req, res)) || res.writeHead(418).end()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: unknown, secret = "wh-s3cret", nonce = `n-${Math.random().toString(36).slice(2, 12)}`) => {
    const raw = JSON.stringify(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const headers = { "x-mend-signature": sign(secret, ts, nonce, raw), "x-mend-timestamp": ts, "x-mend-nonce": nonce };
    return fetch(`${base}/api/ingest/n8n`, { method: "POST", headers, body: raw });
  };
  return { post, runs, failures, broke, close: () => (server.closeAllConnections(), new Promise((r) => server.close(r))) };
}

test("a signed, healthy run is stored as replay history; a garbled one is a silent break for the vendor change", async () => {
  const s = await serve();
  try {
    const good = await s.post(report(1, "Renewal due: Acme Gym · $1,200.00 · 2026-12-31", { customer_name: "Acme Gym", amount: "$1,200.00", due: "2026-12-31" }));
    assert.equal(good.status, 202);
    assert.deepEqual(await good.json(), { stored: true, runId: "run-n8n-1" });
    assert.deepEqual(s.broke, []);

    const bad = await s.post(report(2, "Renewal due: undefined · $1,200.00 · 2026-12-31", { customer: { display_name: "Acme Gym" }, amount: "$1,200.00", due: "2026-12-31" }));
    assert.equal(bad.status, 202);
    const body = (await bad.json()) as { silentBreak: { fields: string[]; fieldPath: string; changeId: string } };
    assert.deepEqual(body.silentBreak, { failureId: "failure-n8n-2", fields: ["text"], fieldPath: "renewal.customer_name", changeId: "chg-mend-demo-vendor-v2" });
    assert.deepEqual(s.broke, ["chg-mend-demo-vendor-v2"]);
    assert.equal(s.failures.get("failure-n8n-2")!.kind, "silent-wrong-data");
    assert.equal(s.runs.length, 2);
  } finally {
    await s.close();
  }
});

test("a signed request with a bad signature or a replayed nonce is refused", async () => {
  const s = await serve();
  try {
    assert.equal((await s.post(report(3, "x", {}), "wrong")).status, 401);
    assert.equal((await s.post(report(3, "ok", {}), "wh-s3cret", "nonce-12345678")).status, 202);
    assert.equal((await s.post(report(3, "ok", {}), "wh-s3cret", "nonce-12345678")).status, 401);
    assert.equal(s.runs.length, 1);
  } finally {
    await s.close();
  }
});
