import { test } from "node:test";
import assert from "node:assert/strict";
import { ConnectionViewSchema } from "../core/types.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const KEY = "n8n_api_live_key_9f2a";
/** A fake n8n: accepts KEY on /api/v1/workflows?limit=1. */
const calls: { url: string; key: string | null }[] = [];
const fakeN8n: typeof fetch = async (input, init) => {
  const key = new Headers(init?.headers).get("x-n8n-api-key");
  calls.push({ url: String(input), key });
  if (!String(input).startsWith("https://acme.app.n8n.cloud/")) throw new TypeError("fetch failed");
  return key === KEY ? Response.json({ data: [] }) : new Response("unauthorized", { status: 401 });
};

test("connections: sealed key, last 4 only, test stores status, scoped", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ fetch: fakeN8n });
  try {
    const a = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"))).cookie;
    const b = (await p.call("POST", "/api/workspaces", { name: "Agency B" }, await cookieFor("github:2"))).cookie;
    const acme = (await p.call("POST", "/api/clients", { name: "Acme Gym" }, a)).json;
    const body = { clientId: acme._id, platform: "n8n", baseUrl: "https://acme.app.n8n.cloud", apiKey: KEY };
    for (const baseUrl of ["http://acme.app.n8n.cloud", "https://127.0.0.1", "https://localhost:5678", "https://10.0.0.8"]) {
      assert.equal((await p.call("POST", "/api/connections", { ...body, baseUrl }, a)).status, 400, baseUrl);
    }
    assert.equal((await p.call("POST", "/api/connections", body, b)).status, 404, "B can't connect A's client");

    const made = await p.call("POST", "/api/connections", body, a);
    assert.equal(made.status, 201);
    assert.deepEqual([made.json.secretLast4, made.json.status, "secret" in made.json], ["9f2a", "untested", false]);
    ConnectionViewSchema.parse(made.json);
    const stored = JSON.stringify(await p.db.collection("connections").findOne({}));
    assert.equal(stored.includes(KEY), false, "the key is never stored in the clear");
    const listed = JSON.stringify((await p.call("GET", `/api/connections?clientId=${acme._id}`, undefined, a)).json);
    assert.ok(listed.includes("9f2a") && !listed.includes(KEY) && !listed.includes('"secret"'));

    const tested = await p.call("POST", `/api/connections/${made.json._id}/test`, undefined, a);
    assert.deepEqual([tested.json.status, "secret" in tested.json], ["connected", false]);
    assert.deepEqual(calls.at(-1), { url: "https://acme.app.n8n.cloud/api/v1/workflows?limit=1", key: KEY });

    const rekeyed = await p.call("PATCH", `/api/connections/${made.json._id}`, { apiKey: "wrong-key-0000" }, a);
    assert.deepEqual([rekeyed.json.status, rekeyed.json.secretLast4], ["untested", "0000"]);
    const bad = await p.call("POST", `/api/connections/${made.json._id}/test`, undefined, a);
    assert.deepEqual([bad.json.status, bad.json.statusDetail], ["error", "the API key was rejected"]);
    assert.equal((await p.call("POST", `/api/connections/${made.json._id}/test`, undefined, b)).status, 404);

    assert.equal((await p.call("DELETE", `/api/connections/${made.json._id}`, undefined, a)).status, 200);
    const actions = (await p.db.collection("audit_events").find({ "target.type": "connection" }).toArray()).map((e) => e.action).sort();
    assert.deepEqual(actions, ["connect", "disconnect", "update"]);
  } finally {
    await p.close();
  }
});

test("no MEND_ENCRYPTION_KEY: a clear 503, nothing stored", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ env: { MEND_SESSION_SECRET: "t".repeat(40) } });
  try {
    const a = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"))).cookie;
    const acme = (await p.call("POST", "/api/clients", { name: "Acme Gym" }, a)).json;
    const r = await p.call("POST", "/api/connections", { clientId: acme._id, platform: "n8n", baseUrl: "https://acme.app.n8n.cloud", apiKey: KEY }, a);
    assert.deepEqual([r.status, r.json.error.code], [503, "encryption_not_configured"]);
    assert.equal(await p.db.collection("connections").countDocuments(), 0);
  } finally {
    await p.close();
  }
});
