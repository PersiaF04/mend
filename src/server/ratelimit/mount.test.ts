import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createHandler, type ApiStore } from "../app.ts";
import { EventHub } from "../sse.ts";

const store: ApiStore = {
  workflows: async () => [],
  impacts: async () => [],
  failure: async () => null,
  proof: async () => null,
  shipChange: async () => ({ id: "c-1" }),
  ping: async () => {},
};

test("the limiter runs before every route, including the product API, and its 429 is logged", async (t) => {
  const seen: string[] = [];
  const logged: unknown[] = [];
  const handler = createHandler({
    store,
    hub: new EventHub(),
    log: (_level, _msg, fields) => void logged.push(fields),
    limit: async (req, res) => {
      seen.push(req.url ?? "");
      if (!req.url?.startsWith("/api/auth/demo")) return false;
      res.writeHead(429, { "retry-after": "7", "content-type": "application/json" }).end('{"error":{"code":"rate_limited"}}');
      return true;
    },
    product: async (_req, res) => (res.writeHead(200).end("{}"), true),
  });
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const r = await fetch(`${base}/api/auth/demo`, { method: "POST" });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "7");
  assert.equal(r.headers.get("access-control-expose-headers"), "retry-after", "the browser can read Retry-After");
  assert.equal((await fetch(`${base}/api/me`)).status, 200, "the product API still answers when not limited");
  assert.deepEqual(seen, ["/api/auth/demo", "/api/me"]);
  assert.ok(logged.some((f) => (f as { status?: number }).status === 429));
});

test("without a limiter the handler behaves as before", async (t) => {
  const server = createServer(createHandler({ store, hub: new EventHub(), log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/healthz`);
  assert.equal(r.status, 200);
});
