import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createLimiter, memoryCounter, type CounterStore } from "./index.ts";

async function serve(gate: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>) {
  const server = createServer(async (req, res) => void ((await gate(req, res)) || res.writeHead(200).end("{}")));
  await new Promise<void>((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (method: string, path: string, headers: Record<string, string> = {}) => fetch(base + path, { method, headers });
  return { call, close: () => server.close() };
}

const env = { MEND_RL_APPROVE: "3/2/60", MEND_RL_DEMO_SIGNIN: "2/0/60" };

test("over the limit answers 429 with Retry-After and a JSON error", async (t) => {
  const s = await serve(createLimiter({ store: memoryCounter(), env, now: () => 90_000 }));
  t.after(s.close);
  const ip = { "x-forwarded-for": "203.0.113.9, 10.0.0.1" };
  assert.equal((await s.call("POST", "/api/auth/demo", ip)).status, 200);
  assert.equal((await s.call("POST", "/api/auth/demo", ip)).status, 200);
  const r = await s.call("POST", "/api/auth/demo", ip);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "30");
  const body = (await r.json()) as { error: { code: string }; retryAfter: number };
  assert.equal(body.error.code, "rate_limited");
  assert.equal(body.retryAfter, 30);
  assert.equal((await s.call("POST", "/api/auth/demo", { "x-forwarded-for": "198.51.100.1" })).status, 200, "another IP has its own budget");
});

test("a session has its own budget under the IP's", async (t) => {
  const s = await serve(createLimiter({ store: memoryCounter(), env, now: () => 0 }));
  t.after(s.close);
  const a = { "x-forwarded-for": "203.0.113.9", cookie: "mend_session=aaa.sig" };
  const b = { "x-forwarded-for": "203.0.113.9", cookie: "mend_session=bbb.sig" };
  assert.equal((await s.call("POST", "/api/approvals", a)).status, 200);
  assert.equal((await s.call("POST", "/api/approvals/rollback", a)).status, 200);
  assert.equal((await s.call("POST", "/api/approvals", a)).status, 429, "session a is over 2");
  assert.equal((await s.call("POST", "/api/approvals", b)).status, 429, "the IP is over 3");
});

test("health checks and unlimited routes never count", async (t) => {
  let calls = 0;
  const store: CounterStore = { incr: async () => ++calls };
  const s = await serve(createLimiter({ store, env }));
  t.after(s.close);
  for (const p of ["/healthz", "/readyz", "/api/version", "/api/workflows"]) assert.equal((await s.call("GET", p)).status, 200);
  assert.equal(calls, 0);
});

test("fails open when Atlas errors or is slow, and MEND_RATELIMIT=0 turns it off", async (t) => {
  const broken: CounterStore = { incr: async () => { throw new Error("down"); } };
  const slow: CounterStore = { incr: () => new Promise((r) => setTimeout(r, 1_000, 999)) };
  const over: CounterStore = { incr: async () => 999 };
  const gates = [createLimiter({ store: broken, env }), createLimiter({ store: slow, env, timeoutMs: 20 }), createLimiter({ store: over, env: { ...env, MEND_RATELIMIT: "0" } })];
  for (const gate of gates) {
    const s = await serve(gate);
    t.after(s.close);
    assert.equal((await s.call("POST", "/api/approvals")).status, 200);
  }
});
