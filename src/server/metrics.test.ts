import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Db } from "mongodb";
import { metricUpdate, type MetricDoc } from "../obs/metrics.ts";
import { metricsRoutes, recordRequests, routeLabel } from "./metrics.ts";

/** A metrics collection in memory: bulkWrite applies metricUpdate's $setOnInsert/$inc. */
function memoryDb() {
  const docs = new Map<string, MetricDoc>();
  const col = {
    createIndex: async () => "minute_1",
    find: () => ({ toArray: async () => [...docs.values()] }),
    bulkWrite: async (ops: Array<{ updateOne: ReturnType<typeof metricUpdate> }>) => {
      for (const { updateOne: u } of ops) {
        const d = docs.get(u.filter._id) ?? ({ _id: u.filter._id, ...u.update.$setOnInsert, count: 0 } as MetricDoc);
        for (const [k, v] of Object.entries(u.update.$inc)) {
          if (k.startsWith("buckets.")) (d.buckets ??= {})[k.slice(8)] = (d.buckets[k.slice(8)] ?? 0) + v;
          else (d as unknown as Record<string, number>)[k] = ((d as unknown as Record<string, number>)[k] ?? 0) + v;
        }
        docs.set(d._id, d);
      }
    },
  };
  return { db: { collection: () => col } as unknown as Db, docs };
}

async function serve(env: NodeJS.ProcessEnv, db: Db) {
  const metrics = metricsRoutes({ db, env });
  const recordRequest = recordRequests({ db, env });
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    recordRequest(req, res);
    if (!(await metrics(req, res))) res.writeHead(200).end("ok");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(r)) };
}

test("GET /api/metrics is 404 while MEND_METRICS_TOKEN is unset, and records nothing", async () => {
  const { db, docs } = memoryDb();
  const { base, close } = await serve({}, db);
  try {
    const res = await fetch(`${base}/api/metrics`, { headers: { authorization: "Bearer anything" } });
    assert.deepEqual([res.status, await res.json()], [404, { error: "not_found", message: "no API route for GET /api/metrics" }]);
    await fetch(`${base}/api/workflows`);
    assert.equal(docs.size, 0);
  } finally {
    await close();
  }
});

test("GET /api/metrics is 401 on a missing or wrong bearer", async () => {
  const { base, close } = await serve({ MEND_METRICS_TOKEN: "m3trics" }, memoryDb().db);
  try {
    const res = await fetch(`${base}/api/metrics`);
    assert.deepEqual([res.status, res.headers.get("www-authenticate"), await res.json()], [401, "Bearer", { error: "unauthorized", message: "bad metrics token" }]);
    assert.equal((await fetch(`${base}/api/metrics`, { headers: { authorization: "Bearer m3tric" } })).status, 401);
  } finally {
    await close();
  }
});

test("GET /api/metrics serves Prometheus text with the recorded requests", async () => {
  const { db } = memoryDb();
  const { base, close } = await serve({ MEND_METRICS_TOKEN: "m3trics" }, db);
  try {
    await (await fetch(`${base}/api/incidents/chg-1`)).text();
    await new Promise((r) => setTimeout(r, 20));
    const res = await fetch(`${base}/api/metrics`, { headers: { authorization: "Bearer m3trics" } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/plain; version=0\.0\.4/);
    const body = await res.text();
    assert.match(body, /# TYPE mend_http_requests_total counter/);
    assert.match(body, /mend_http_requests_total\{method="GET",route="\/api\/incidents",status="200"\} 1/);
    assert.match(body, /mend_http_request_duration_ms_count\{method="GET",route="\/api\/incidents"\} 1/);
    assert.doesNotMatch(body, /route="\/api\/metrics"/, "the scrape doesn't count itself");
  } finally {
    await close();
  }
});

test("route labels stay low-cardinality", () => {
  assert.equal(routeLabel("/api/incidents/chg-1/memory"), "/api/incidents");
  assert.equal(routeLabel("/healthz"), "/healthz");
  assert.equal(routeLabel("/"), "/");
});
