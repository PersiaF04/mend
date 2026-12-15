import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { n8nWebhook, SECRET_HEADER } from "./ingest.ts";

const BODY = { execution: { id: 6214, lastNodeExecuted: "Fail: no subscription id" }, workflow: { id: "3uYBw1cQvJGTzd5G", name: "Mend demo" } };

async function serve(env: NodeJS.ProcessEnv, fail = false) {
  const asked: string[] = [];
  const hook = n8nWebhook({
    db: {} as Db,
    env,
    log: () => {},
    ingest: async (workflowId) => {
      asked.push(workflowId);
      if (fail) throw new Error("n8n down");
      return { newRuns: 1, failures: [{ _id: "failure-n8n-6214" } as never], unknownWorkflow: [] };
    },
  });
  const server = createServer(async (req, res) => void ((await hook(req, res)) || res.writeHead(418).end()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (secret?: string, body: unknown = BODY) =>
    fetch(`${base}/api/ingest/n8n`, { method: "POST", headers: secret ? { [SECRET_HEADER]: secret } : {}, body: JSON.stringify(body) });
  return { base, asked, post, close: () => (server.closeAllConnections(), new Promise((r) => server.close(r))) };
}

test("POST /api/ingest/n8n needs the shared secret, and is closed when none is set", async () => {
  const closed = await serve({});
  try {
    assert.equal((await closed.post("anything")).status, 401);
  } finally {
    await closed.close();
  }
  const s = await serve({ N8N_WEBHOOK_SECRET: "wh-s3cret" });
  try {
    assert.equal((await s.post()).status, 401);
    assert.equal((await s.post("wrong")).status, 401);
    assert.deepEqual(s.asked, []);
  } finally {
    await s.close();
  }
});

test("a failed execution from the Error Trigger is ingested for its workflow", async () => {
  const s = await serve({ N8N_WEBHOOK_SECRET: "wh-s3cret" });
  try {
    const res = await s.post("wh-s3cret");
    assert.equal(res.status, 202);
    assert.deepEqual(await res.json(), { executionId: "6214", newRuns: 1, failures: ["failure-n8n-6214"], unknownWorkflow: [] });
    assert.deepEqual(s.asked, ["3uYBw1cQvJGTzd5G"]);
    assert.equal((await s.post("wh-s3cret", { workflow: {} })).status, 400);
    assert.equal((await fetch(`${s.base}/api/ingest/n8n`)).status, 418, "GET is not this route's");
  } finally {
    await s.close();
  }
});

test("n8n being unreachable is a 502 without the cause in the response", async () => {
  const s = await serve({ N8N_WEBHOOK_SECRET: "wh-s3cret" }, true);
  try {
    const res = await s.post("wh-s3cret");
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /n8n down/);
  } finally {
    await s.close();
  }
});

test("#372: each stored failure is handed to the break alert after the 202", async () => {
  const told: string[] = [];
  const hook = n8nWebhook({
    db: {} as Db, env: { N8N_WEBHOOK_SECRET: "wh-s3cret" }, log: () => {},
    ingest: async () => ({ newRuns: 1, failures: [{ _id: "failure-n8n-6214" } as never], unknownWorkflow: [] }),
    onFailure: (id) => void told.push(id),
  });
  const server = createServer(async (req, res) => void ((await hook(req, res)) || res.writeHead(418).end()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/ingest/n8n`, { method: "POST", headers: { [SECRET_HEADER]: "wh-s3cret" }, body: JSON.stringify(BODY) });
    assert.equal(res.status, 202);
    assert.deepEqual(told, ["failure-n8n-6214"]);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
