import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { N8nRest, toExecution } from "./n8n.ts";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../fixtures/n8n/${name}`, import.meta.url), "utf8"));

/** A fetch that answers from a route table and records every request. */
function recorded(routes: Record<string, unknown>) {
  const calls: Array<{ method: string; url: string; headers: Record<string, string>; body?: unknown }> = [];
  const fetch = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const path = new URL(url).pathname;
    const hit = routes[`${method} ${path}`];
    return hit === undefined ? new Response("not found", { status: 404 }) : Response.json(hit);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const n8n = (routes: Record<string, unknown>) => {
  const r = recorded(routes);
  return { api: new N8nRest({ baseUrl: "https://n8n.test/", apiKey: "test-key", fetch: r.fetch }), calls: r.calls };
};

test("lists failed executions with their data and normalises them", async () => {
  const { api, calls } = n8n({ "GET /api/v1/executions": fixture("executions-error.json") });
  const [exec] = await api.listExecutions({ workflowId: "3uYBw1cQvJGTzd5G", limit: 5 });
  const q = new URL(calls[0]!.url).searchParams;
  assert.equal(calls[0]!.headers["X-N8N-API-KEY"], "test-key");
  assert.deepEqual([q.get("includeData"), q.get("status"), q.get("workflowId"), q.get("limit")], ["true", "error", "3uYBw1cQvJGTzd5G", "5"]);
  assert.equal(exec!.id, "6214");
  assert.equal(exec!.status, "error");
  assert.deepEqual(exec!.error, { node: "Fail: no subscription id", message: "Renewal deal has no subscription id (invoice in_demo_0042)" });
  assert.deepEqual(exec!.runData["Map invoice to deal"], [{ invoice_id: "in_demo_0042", subscription_id: "", amount_paid: 4900 }]);
  assert.deepEqual(exec!.runData["Fail: no subscription id"], []);
});

test("gets a workflow and pages through the list", async () => {
  const wf = fixture("workflow-3uYBw1cQvJGTzd5G.json");
  const { api, calls } = n8n({ "GET /api/v1/workflows/3uYBw1cQvJGTzd5G": wf, "GET /api/v1/workflows": { data: [wf], nextCursor: null } });
  assert.equal((await api.getWorkflow("3uYBw1cQvJGTzd5G")).nodes.length, 5);
  assert.deepEqual((await api.listWorkflows()).map((w) => w.id), ["3uYBw1cQvJGTzd5G"]);
  assert.equal(calls[0]!.url, "https://n8n.test/api/v1/workflows/3uYBw1cQvJGTzd5G");
});

test("surfaces n8n errors with status and body", async () => {
  const { api } = n8n({});
  await assert.rejects(api.getWorkflow("nope"), /GET \/api\/v1\/workflows\/nope failed: 404 not found/);
});

test("re-runs only the dirty nodes from recorded runData, then waits for the result", async () => {
  const wf = fixture("workflow-3uYBw1cQvJGTzd5G.json");
  const failed = fixture("executions-error.json").data[0];
  const polls = [{ ...failed, status: "running" }, { ...failed, id: "7001", status: "success" }];
  const r = recorded({ "POST /rest/workflows/3uYBw1cQvJGTzd5G/run": { data: { executionId: "7001" } } });
  const fetch = (async (url: string, init?: RequestInit) =>
    url.includes("/api/v1/executions/7001") ? (r.calls.push({ method: "GET", url, headers: {} }), Response.json(polls.shift())) : r.fetch(url, init)) as typeof globalThis.fetch;
  const api = new N8nRest({ baseUrl: "https://n8n.test", apiKey: "k", fetch, wait: async () => {} });
  const runData = failed.data.resultData.runData;
  const exec = await api.runPartial(wf, { "Stripe invoice.paid": runData["Stripe invoice.paid"] }, ["Map invoice to deal"]);
  assert.equal(r.calls[0]!.body && (r.calls[0]!.body as { dirtyNodeNames: string[] }).dirtyNodeNames[0], "Map invoice to deal");
  assert.ok((r.calls[0]!.body as { runData: object }).runData);
  assert.equal(r.calls.length, 3); // run, then two polls
  assert.deepEqual([exec.id, exec.status], ["7001", "success"]);
});

test("pins plain items as n8n items and updates only writable fields", async () => {
  const wf = { ...fixture("workflow-3uYBw1cQvJGTzd5G.json"), active: true };
  const { api, calls } = n8n({
    "POST /rest/workflows/3uYBw1cQvJGTzd5G/run": { data: { executionId: "6214" } },
    "GET /api/v1/executions/6214": fixture("executions-error.json").data[0],
    "PUT /api/v1/workflows/3uYBw1cQvJGTzd5G": wf,
  });
  const exec = await api.runWithPinnedData(wf, { "Stripe invoice.paid": [{ body: { id: "evt_1" } }] });
  assert.equal(exec.status, "error");
  const sent = calls[0]!.body as { workflowData: { pinData: Record<string, unknown> } };
  assert.deepEqual(sent.workflowData.pinData, { "Stripe invoice.paid": [{ json: { body: { id: "evt_1" } } }] });
  await api.updateWorkflow(wf.id, wf);
  assert.deepEqual(Object.keys(calls[2]!.body as object), ["name", "nodes", "connections", "settings"]);
});

test("#390: a workflowId that isn't a string can't become a Mongo operator", () => {
  const raw = { id: 7, workflowId: { $ne: null }, status: "error", startedAt: "2025-12-15T09:00:00Z" } as unknown as Parameters<typeof toExecution>[0];
  assert.equal(typeof toExecution(raw).workflowId, "string");
});

test("a stalled n8n aborts after timeoutMs instead of hanging (#160)", async () => {
  // Holds the event loop open the way a real stalled socket does; only the abort ends it.
  const hang = (async (_url: string, init: RequestInit) => new Promise((_, reject) => {
    const socket = setTimeout(() => reject(new Error("never aborted")), 5_000);
    init.signal!.addEventListener("abort", () => { clearTimeout(socket); reject(init.signal!.reason); });
  })) as unknown as typeof globalThis.fetch;
  const n8n = new N8nRest({ baseUrl: "https://n8n.test", apiKey: "k", fetch: hang, timeoutMs: 20 });
  await assert.rejects(n8n.getWorkflow("wf"), /TimeoutError|timed out|aborted/i);
});
