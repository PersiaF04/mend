// The n8n applier PUTs the patched workflow definition with the injected key and
// never throws; Make and Zapier are recorded fakes. No test touches the network —
// the real applier runs only against an injected fake fetchImpl.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fix } from "../core/types.ts";
import { n8nApplier, platformAppliers, recordedApplier } from "./appliers.ts";

const fix: Fix = {
  _id: "fix-9",
  workflowId: "wf-9",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [{ node: "Set deal", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  patchedDefinition: { name: "Send invoice", nodes: [{ name: "Set deal" }], connections: {} },
  createdAt: new Date(),
};

const base = "https://n8n.example.test";
const env = { baseUrl: base, apiKey: "test-key" };

test("n8n PUTs the patched definition to the workflow URL with the api key", async () => {
  let seen: { input: string | URL | Request; init?: RequestInit } | undefined;
  const fetchImpl: typeof fetch = async (input, init) => {
    seen = { input, init };
    return new Response("{}", { status: 200 });
  };
  const res = await n8nApplier({ ...env, fetchImpl }).apply(fix);
  assert.equal(res.platform, "n8n");
  assert.equal(res.ok, true);
  assert.equal(seen?.input, `${base}/api/v1/workflows/wf-9`);
  assert.equal(seen?.init?.method, "PUT");
  const headers = seen?.init?.headers as Record<string, string>;
  assert.equal(headers["X-N8N-API-KEY"], "test-key");
  assert.equal(headers["content-type"], "application/json");
  assert.equal(seen?.init?.body, JSON.stringify({ ...(fix.patchedDefinition as object), settings: {} }));
});

test("a non-ok n8n answer reports the status instead of throwing", async () => {
  const fetchImpl: typeof fetch = async () => new Response("oops", { status: 500 });
  const res = await n8nApplier({ ...env, fetchImpl }).apply(fix);
  assert.equal(res.platform, "n8n");
  assert.equal(res.ok, false);
  assert.match(res.detail ?? "", /n8n answered 500/);
});

test("a thrown fetch is reported as unreachable, not thrown through", async () => {
  const fetchImpl: typeof fetch = async () => {
    throw new Error("socket closed");
  };
  const res = await n8nApplier({ ...env, fetchImpl }).apply(fix);
  assert.equal(res.ok, false);
  assert.match(res.detail ?? "", /n8n unreachable/);
});

test("no patched definition fails before fetch is ever called", async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return new Response("{}");
  };
  const res = await n8nApplier({ ...env, fetchImpl }).apply({ ...fix, patchedDefinition: undefined });
  assert.equal(res.ok, false);
  assert.match(res.detail ?? "", /no patched definition to PUT/);
  assert.equal(calls, 0);
});

test("recordedApplier answers ok with its note", async () => {
  const res = await recordedApplier("make", "custom recorded note").apply(fix);
  assert.deepEqual(res, { platform: "make", ok: true, detail: "custom recorded note" });
});

test("platformAppliers with no env returns three recorded appliers", async () => {
  const appliers = platformAppliers({});
  assert.deepEqual(appliers.map((a) => a.platform), ["n8n", "make", "zapier"]);
  for (const applier of appliers) {
    const res = await applier.apply(fix);
    assert.equal(res.ok, true);
    assert.match(res.detail ?? "", /recorded/);
  }
});

test("platformAppliers with both env vars puts the real n8n applier first", async () => {
  const appliers = platformAppliers({ N8N_URL: base, N8N_API_KEY: "test-key" });
  assert.equal(appliers.length, 3);
  assert.deepEqual(appliers.map((a) => a.platform), ["n8n", "make", "zapier"]);
  // A real n8n applier refuses a fix with nothing to PUT before any network is
  // touched — a recorded fake would have said ok. Still no network call here.
  const res = await appliers[0].apply({ ...fix, patchedDefinition: undefined });
  assert.equal(res.ok, false);
  assert.match(res.detail ?? "", /no patched definition to PUT/);
});

test("#205: a workflowId can't change the n8n API path", async () => {
  let url = "";
  const fetchImpl: typeof fetch = async (input) => ((url = String(input)), new Response("{}", { status: 200 }));
  await n8nApplier({ ...env, fetchImpl }).apply({ ...fix, workflowId: "../credentials" });
  assert.equal(url, `${base}/api/v1/workflows/..%2Fcredentials`);
  assert.equal(new URL(url).pathname, "/api/v1/workflows/..%2Fcredentials");
});

test("#637: n8n's own id and only the writable fields go to n8n; N8N_API_URL works; a Make fix is not PUT", async () => {
  const seen: Array<{ url: string; body: string }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => (seen.push({ url, body: String(init.body) }), new Response("{}"))) as typeof fetch;
  const def = { id: "LiveDemo1", name: "Renewals", active: true, createdAt: "x", nodes: [{ name: "Compose alert" }], connections: {}, settings: { executionOrder: "v1" } };
  assert.equal((await n8nApplier({ baseUrl: `${base}/`, apiKey: "k", fetchImpl }).apply({ ...fix, workflowId: "wf-live-demo-n8n-LiveDemo1", patchedDefinition: def })).ok, true);
  assert.equal(seen[0]?.url, `${base}/api/v1/workflows/LiveDemo1`);
  assert.deepEqual(JSON.parse(seen[0]!.body), { name: "Renewals", nodes: def.nodes, connections: {}, settings: { executionOrder: "v1" } });
  const make = await n8nApplier({ ...env, fetchImpl }).apply({ ...fix, patchedDefinition: { flow: [] } });
  assert.deepEqual([make.ok, seen.length], [true, 1]);
  const [n8n] = platformAppliers({ N8N_API_URL: base, N8N_API_KEY: "k" });
  assert.doesNotMatch((await n8n!.apply({ ...fix, patchedDefinition: { flow: [] } })).detail ?? "", /recorded/);
});
