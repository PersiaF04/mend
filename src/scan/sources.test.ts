import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Connection } from "../core/types.ts";
import { isSampleConnection, mapLimit, sourceFor } from "./sources.ts";

const fixture = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8"));
const conn = (platform: Connection["platform"], extra: Partial<Connection> = {}): Connection => ({
  _id: `conn-${platform}`, workspaceId: "ws-a", clientId: "cl-acme", platform, baseUrl: "https://acme.example.com",
  status: "connected", secret: { v: 1, iv: "", tag: "", data: "" }, secretLast4: "9f2a", createdAt: new Date(), ...extra,
});
const sample = (p: Connection["platform"]) => conn(p, { secretLast4: "demo", statusDetail: "Sample data: recorded runs, not a live account" });

test("sample connections list the client's recorded workflows on that platform, in the workspace", async () => {
  assert.equal(isSampleConnection(sample("n8n")), true);
  assert.equal(isSampleConnection(conn("n8n")), false);
  const src = sourceFor(sample("n8n"), "Acme Gym", { apiKey: "unused" });
  const wfs = await src.list();
  assert.equal(src.kind, "sample");
  assert.ok(wfs.some((w) => w._id === "wf-acme-n8n-send-invoice"));
  assert.ok(wfs.every((w) => w.client === "Acme Gym" && w.platform === "n8n" && w.workspaceId === "ws-a"));
});

test("n8n: lists through the REST adapter and ingests field paths", async () => {
  const seen: string[] = [];
  const f: typeof fetch = async (url, init) => {
    seen.push(`${new Headers(init?.headers).get("x-n8n-api-key")} ${url}`);
    return Response.json({ data: [fixture("n8n/workflow-3uYBw1cQvJGTzd5G.json")], nextCursor: null });
  };
  const [wf] = await sourceFor(conn("n8n"), "Acme Gym", { apiKey: "key-9f2a", fetch: f }).list();
  assert.match(seen[0] ?? "", /^key-9f2a https:\/\/acme\.example\.com\/api\/v1\/workflows/);
  assert.equal(wf?.externalId, "3uYBw1cQvJGTzd5G");
  assert.ok(wf?.fieldPaths.includes("invoice.subscription"));
  assert.equal(wf?.workspaceId, "ws-a");
});

test("make: lists scenarios, then reads each blueprint", async () => {
  const rec = fixture("make/110534.json");
  const f: typeof fetch = async (url) =>
    String(url).includes("/blueprint")
      ? Response.json({ response: { blueprint: rec.blueprint } })
      : Response.json({ scenarios: [{ id: 110534, name: "Renewal reminder", isEnabled: true }] });
  const [wf] = await sourceFor(conn("make"), "Acme Gym", { apiKey: "token-9f2a", fetch: f }).list();
  assert.equal(wf?.platform, "make");
  assert.equal(wf?.name, "Renewal reminder");
  assert.ok(wf?.vendors.includes("stripe"));
});

test("zapier: calls the fixed API host, whatever the connection's baseUrl", async () => {
  const urls: string[] = [];
  const f: typeof fetch = async (url) => {
    urls.push(String(url));
    return Response.json({ data: [{ id: "155762", title: "Member churn alert", steps: [{ id: "1", action: "stripe:invoice_paid" }] }], links: {} });
  };
  const wfs = await sourceFor(conn("zapier"), "Acme Gym", { apiKey: "tok", fetch: f }).list();
  assert.match(urls[0] ?? "", /^https:\/\/api\.zapier\.com\/v2\/zaps/);
  assert.equal(wfs[0]?.platform, "zapier");
});

test("mapLimit keeps order and caps concurrency", async () => {
  let live = 0;
  let peak = 0;
  const out = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
    peak = Math.max(peak, ++live);
    await new Promise((r) => setTimeout(r, n));
    live--;
    return n * 10;
  });
  assert.deepEqual(out, [50, 10, 30, 20, 40]);
  assert.equal(peak, 2);
});
