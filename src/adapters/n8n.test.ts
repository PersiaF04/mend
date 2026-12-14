import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { N8nRest } from "./n8n.ts";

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
