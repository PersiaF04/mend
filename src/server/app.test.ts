import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { versionInfo } from "../version.ts";
import { createHandler, type ApiStore } from "./app.ts";
import { EventHub } from "./sse.ts";

const shipped: unknown[] = [];
const store: ApiStore = {
  workflows: async () => [{ id: "wf-1" }],
  impacts: async (f) => [{ workflowId: "wf-1", severity: "high", changeId: f?.changeId ?? "any" }],
  failure: async (id) => (id === "f-1" ? { id } : null),
  proof: async () => null,
  shipChange: async (body) => (shipped.push(body), { id: "c-1" }),
  ping: async () => {
    if (!up) throw new Error("db down");
  },
};
let up = true;

async function withServer(fn: (base: string, hub: EventHub) => Promise<void>): Promise<void> {
  const hub = new EventHub();
  const server: Server = createServer(createHandler({ store, hub, triggerToken: "s3cret", log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`, hub);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

test("serves REST reads with CORS", () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/api/workflows`);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await res.json(), [{ id: "wf-1" }]);
    assert.equal((await fetch(`${base}/api/failures/f-1`)).status, 200);
    assert.equal((await fetch(`${base}/api/proofs/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
  }));

test("POST /api/changes needs the shared token", () =>
  withServer(async (base) => {
    const post = (auth?: string) =>
      fetch(`${base}/api/changes`, {
        method: "POST",
        headers: auth ? { authorization: `Bearer ${auth}` } : {},
        body: JSON.stringify({ vendor: "stripe" }),
      });
    assert.equal((await post()).status, 401);
    assert.equal((await post("wrong")).status, 401);
    const ok = await post("s3cret");
    assert.equal(ok.status, 202);
    assert.deepEqual(await ok.json(), { id: "c-1" });
    assert.deepEqual(shipped, [{ vendor: "stripe" }]);
  }));

test("streams stage events over SSE", () =>
  withServer(async (base, hub) => {
    const res = await fetch(`${base}/api/events`);
    assert.equal(res.headers.get("content-type"), "text/event-stream");
    const reader = res.body!.getReader();
    await reader.read(); // ": connected"
    hub.publish({ stage: "flagged", collection: "impacts", doc: { workflowId: "wf-1" } });
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    assert.match(text, /^event: flagged\ndata: .*"workflowId":"wf-1"/);
    await reader.cancel();
  }));

test("health, readiness, version and the impact filter", () =>
  withServer(async (base) => {
    assert.deepEqual(await (await fetch(`${base}/healthz`)).json(), { ok: true });
    assert.equal((await fetch(`${base}/readyz`)).status, 200);
    up = false;
    assert.equal((await fetch(`${base}/readyz`)).status, 503);
    up = true;
    assert.deepEqual(await (await fetch(`${base}/api/version`)).json(), versionInfo());
    const [imp] = (await (await fetch(`${base}/api/impacts?changeId=chg-stripe-basil`)).json()) as { changeId: string }[];
    assert.equal(imp.changeId, "chg-stripe-basil");
  }));

test("POST /api/changes/:id/ship ships a known change by id, behind the token", () =>
  withServer(async (base) => {
    const ship = (auth?: string) =>
      fetch(`${base}/api/changes/chg-stripe-basil/ship`, { method: "POST", headers: auth ? { authorization: `Bearer ${auth}` } : {} });
    assert.equal((await ship()).status, 401);
    assert.equal((await ship("s3cret")).status, 202);
    assert.deepEqual(shipped.at(-1), { _id: "chg-stripe-basil" });
  }));
