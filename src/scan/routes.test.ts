import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";
import { productRouter } from "../server/routes/product.ts";

const n8nWorkflow = JSON.parse(readFileSync(new URL("../../fixtures/n8n/workflow-3uYBw1cQvJGTzd5G.json", import.meta.url), "utf8"));
const fakeN8n: typeof fetch = async (url) =>
  String(url).startsWith("https://acme.app.n8n.cloud/api/v1/workflows") ? Response.json({ data: [n8nWorkflow], nextCursor: null }) : new Response("no", { status: 404 });

type Call = Awaited<ReturnType<typeof startProduct>>["call"];
async function untilDone(call: Call, id: string, cookie: string) {
  for (let i = 0; i < 100; i++) {
    const r = await call("GET", `/api/scan/${id}`, undefined, cookie);
    if (r.json.status === "done" || r.json.status === "error") return r.json;
    await new Promise((res) => setTimeout(res, 50));
  }
  throw new Error("scan never finished");
}

/** The SSE body, read to its end (the stream closes once the scan is done). */
async function sseText(db: Awaited<ReturnType<typeof startProduct>>["db"], path: string, cookie: string): Promise<string> {
  const { SECRET_ENV } = await import("../product/testkit.ts");
  const route = productRouter({ db, env: SECRET_ENV });
  const server = createServer(async (req, res) => void ((await route(req, res)) || res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  try {
    const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { cookie } });
    assert.equal(r.headers.get("content-type"), "text/event-stream");
    return await r.text();
  } finally {
    server.close();
  }
}

test("scan API: the demo connection scans in under 5 s, streams its stages, scoped by workspace", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ fetch: fakeN8n });
  try {
    const demo = (await p.call("POST", "/api/auth/demo")).cookie!;
    const t0 = Date.now();
    const post = await p.call("POST", "/api/scan", { connectionId: "conn-acme-gym-n8n" }, demo);
    assert.equal(post.status, 202, JSON.stringify(post.json));
    assert.equal(post.json._id, "scan-conn-acme-gym-n8n");
    assert.equal(post.json.events, "/api/scan/scan-conn-acme-gym-n8n/events");
    const done = await untilDone(p.call, post.json._id, demo);
    assert.ok(Date.now() - t0 < 5000, "the demo scan finishes in under 5 s");
    assert.equal(done.status, "done");
    assert.equal(done.source, "sample");
    assert.ok(done.atRisk.some((r: { workflowId: string }) => r.workflowId === "wf-acme-n8n-send-invoice"));

    const body = await sseText(p.db, `/api/scan/${post.json._id}/events`, demo);
    assert.deepEqual([...body.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]), ["queued", "listing", "analyzing", "done"]);

    const other = (await p.call("POST", "/api/workspaces", { name: "Other Agency" }, await cookieFor("github:9"))).cookie!;
    assert.equal((await p.call("GET", `/api/scan/${post.json._id}`, undefined, other)).status, 404);
    assert.equal((await p.call("POST", "/api/scan", { connectionId: "conn-acme-gym-n8n" }, other)).status, 404);
    assert.equal((await p.call("POST", "/api/scan", {}, demo)).status, 400);
    assert.equal((await p.call("GET", "/api/scan/scan-nope")).status, 401);
  } finally {
    await p.close();
  }
});

test("scan API: a live n8n connection lists through its adapter", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ fetch: fakeN8n });
  try {
    const owner = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"))).cookie!;
    const client = (await p.call("POST", "/api/clients", { name: "Acme Gym" }, owner)).json;
    const conn = (await p.call("POST", "/api/connections", { clientId: client._id, platform: "n8n", baseUrl: "https://acme.app.n8n.cloud", apiKey: "n8n_api_live_key_9f2a" }, owner)).json;
    const post = await p.call("POST", "/api/scan", { connectionId: conn._id }, owner);
    assert.equal(post.status, 202, JSON.stringify(post.json));
    const done = await untilDone(p.call, post.json._id, owner);
    assert.equal(done.source, "n8n");
    assert.equal(done.counts.workflows, 1);
    assert.equal(done.counts.atRisk, 1);
  } finally {
    await p.close();
  }
});
