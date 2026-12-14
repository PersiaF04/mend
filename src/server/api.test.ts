import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { createApi } from "./api.ts";
import type { wire } from "./wire.ts";

/** A Db whose collections accept any call and hold nothing. */
const cursor = { sort: () => cursor, limit: () => cursor, toArray: async () => [] };
const coll = new Proxy({}, { get: (_t, k) => (k === "find" ? () => cursor : async () => null) });
const db = { collection: () => coll, databaseName: "mend" } as unknown as Db;

const fakeWire = (async () => ({
  services: { approvals: async () => [{ _id: "ap-1" }] },
  orchestrator: {},
  close: async () => {},
})) as unknown as typeof wire;

async function serve(onShip?: (id: string) => void) {
  const env = { MEND_TRIGGER_TOKEN: "t0k" };
  const { handler } = await createApi(db, { log: () => {}, env, wire: fakeWire, ...(onShip && { onShip: async (c: { _id: string }) => onShip(c._id) }) });
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => (server.closeAllConnections(), new Promise((r) => server.close(r))) };
}

test("createApi serves the service routes and the product API, the same on Vercel as locally", async () => {
  const { base, close } = await serve();
  try {
    assert.deepEqual(await (await fetch(`${base}/api/approvals`, { headers: { authorization: "Bearer t0k" } })).json(), { approvals: [{ _id: "ap-1" }] });
    const providers = await fetch(`${base}/api/auth/providers`);
    assert.equal(providers.status, 200, "the product router is mounted");
    assert.equal((await fetch(`${base}/api/version`)).status, 200);
    assert.equal((await fetch(`${base}/api/approvals`)).status, 401, "#204: reads need a session or the token");
    const hook = await fetch(`${base}/api/ingest/n8n`, { method: "POST", body: "{}" });
    assert.equal(hook.status, 401, "the n8n webhook is mounted and closed without N8N_WEBHOOK_SECRET");
  } finally {
    await close();
  }
});

test("a shipped change runs onShip after it is written (no watcher on Vercel)", async () => {
  const shipped: string[] = [];
  const { base, close } = await serve((id) => shipped.push(id));
  try {
    const res = await fetch(`${base}/api/changes/chg-stripe-basil/ship`, { method: "POST", headers: { authorization: "Bearer t0k" } });
    assert.equal(res.status, 202);
    assert.deepEqual(shipped, ["chg-stripe-basil"]);
  } finally {
    await close();
  }
});
