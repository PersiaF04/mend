import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createHandler, type ApiStore } from "./app.ts";
import { EventHub } from "./sse.ts";

const store = { workflows: async () => [], impacts: async () => [], failure: async () => null, proof: async () => null, shipChange: async () => ({ id: "c" }), ping: async () => {} } satisfies ApiStore;

test("POST /api/demo/reset: trigger token, demo workspace only, 501 until wired", async () => {
  let resets = 0;
  const services = { demoReset: async () => ({ workflows: 23, runs: 350, fixes: 2, n: ++resets }) };
  const servers = [createHandler({ store, hub: new EventHub(), triggerToken: "t", services, log: () => {} }), createHandler({ store, hub: new EventHub(), triggerToken: "t", log: () => {} })].map(createServer);
  await Promise.all(servers.map((s) => new Promise<void>((r) => s.listen(0, "127.0.0.1", r))));
  const [wired, bare] = servers.map((s) => `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/demo/reset`);
  const post = (url: string, body: unknown, token?: string) =>
    fetch(url, { method: "POST", body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {} });
  try {
    assert.equal((await post(wired!, {})).status, 401, "no token");
    assert.equal((await post(wired!, {}, "nope")).status, 401, "wrong token");
    assert.equal((await post(wired!, { workspaceId: "ws-acme-agency" }, "t")).status, 403, "never another workspace");
    assert.equal(resets, 0);
    const ok = await post(wired!, {}, "t");
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { workflows: 23, runs: 350, fixes: 2, n: 1 });
    assert.equal((await post(wired!, { workspaceId: "ws-northlight" }, "t")).status, 200);
    assert.equal((await post(bare!, {}, "t")).status, 501);
  } finally {
    servers.forEach((s) => s.close());
  }
});
