import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import { createApi } from "./api.ts";
import { shipOnVercel } from "./jobs.ts";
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

/** Just enough of Atlas for shipping on Vercel: workflows and impacts hold documents, the rest nothing. */
function memoryDb(seed: Record<string, Array<{ _id: string }>>): Db {
  const docs = new Map(Object.entries(seed).map(([name, list]) => [name, new Map(list.map((d) => [d._id, d]))]));
  const coll = (name: string) => {
    const held = docs.get(name) ?? docs.set(name, new Map()).get(name)!;
    const all = { sort: () => all, limit: () => all, toArray: async () => [...held.values()] };
    const write = async (ops: Array<{ updateOne: { filter: { _id: string }; update: { $set: object; $setOnInsert: object } } }>) => {
      for (const { updateOne: u } of ops) held.set(u.filter._id, { ...u.update.$setOnInsert, ...held.get(u.filter._id), ...u.update.$set, _id: u.filter._id });
    };
    return new Proxy({}, { get: (_t, k) => (k === "find" ? () => all : k === "bulkWrite" ? write : async () => null) });
  };
  return { collection: coll, databaseName: "mend" } as unknown as Db;
}

test("#411 regression: POST /api/changes on Vercel writes impacts before its 202, as deploy-smoke reads them", async () => {
  const db = memoryDb({ workflows: WORKFLOWS });
  const wired = (async () => ({ services: {}, orchestrator: { onChange: async () => ({ impacts: [] }) }, close: async () => {} })) as unknown as typeof wire;
  const { handler } = await createApi(db, { log: () => {}, env: { MEND_TRIGGER_TOKEN: "t0k" }, wire: wired, onShip: shipOnVercel(db, () => {}) });
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const auth = { authorization: "Bearer t0k" };
  try {
    const shipped = await fetch(`${base}/api/changes`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(BASIL) });
    assert.equal(shipped.status, 202);
    const impacts = (await (await fetch(`${base}/api/impacts`, { headers: auth })).json()) as Array<{ changeId: string; client: string }>;
    assert.ok(impacts.length > 0, "the change flagged workflows");
    assert.equal(impacts.length, 7, "every Basil workflow, no decoy");
    assert.ok(impacts.every((i) => i.changeId === BASIL._id));
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test("createApi rate limits demo sign-in and the n8n webhook with 429 + Retry-After; MEND_RATELIMIT=0 turns it off (#349)", async () => {
  const { memoryCounter } = await import("./ratelimit/index.ts");
  const tight = { MEND_TRIGGER_TOKEN: "t0k", MEND_RL_DEMO_SIGNIN: "1/0/60", MEND_RL_INGEST: "1/0/60" };
  for (const env of [tight, { ...tight, MEND_RATELIMIT: "0" }] as NodeJS.ProcessEnv[]) {
    const { handler } = await createApi(db, { log: () => {}, env, wire: fakeWire, counter: memoryCounter() });
    const server = createServer(handler);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const twice = async (path: string) => {
        const first = await fetch(`${base}${path}`, { method: "POST", body: "{}" });
        await first.arrayBuffer();
        return [first, await fetch(`${base}${path}`, { method: "POST", body: "{}" })] as const;
      };
      for (const path of ["/api/auth/demo", "/api/ingest/n8n"]) {
        const [first, second] = await twice(path);
        assert.notEqual(first.status, 429, `${path}: the first request goes through`);
        if (env.MEND_RATELIMIT === "0") {
          assert.notEqual(second.status, 429, `${path}: off when MEND_RATELIMIT=0`);
          continue;
        }
        assert.equal(second.status, 429, `${path}: over the limit`);
        assert.ok(Number(second.headers.get("retry-after")) >= 1);
        assert.equal(((await second.json()) as { error: { code: string } }).error.code, "rate_limited");
      }
      assert.equal((await fetch(`${base}/api/version`)).status, 200, "unlimited routes are untouched");
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  }
});

test("#858: a throw from a route served before the app is a JSON 500, logged with its stack", async () => {
  const broken = new Proxy({}, { get: () => () => { throw new Error("connect ECONNREFUSED 10.0.0.7:27017"); } });
  const bad = { collection: () => broken, databaseName: "mend" } as unknown as Db;
  const logged: Array<[string, Record<string, unknown>]> = [];
  const { handler } = await createApi(bad, { log: (_l, msg, f) => void logged.push([msg, f ?? {}]), env: { MEND_METRICS_TOKEN: "m", MEND_RATELIMIT: "0" }, wire: fakeWire });
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/metrics`, { headers: { authorization: "Bearer m" } });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: "internal", message: "something went wrong on our side; try again in a moment" });
    const [, fields] = logged.find(([msg]) => msg === "unhandled")!;
    assert.match(String(fields.stack), /ECONNREFUSED/, "the driver's text is logged, never sent");
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
