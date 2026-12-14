import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MakeRest } from "../../src/adapters/make.ts";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/make/${name}`, import.meta.url), "utf8"));

function make(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, headers: init.headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const hit = routes[`${method} ${new URL(url).pathname}`];
    return hit === undefined ? new Response("not found", { status: 404 }) : Response.json(typeof hit === "function" ? hit(url) : hit);
  };
  return { api: new MakeRest({ baseUrl: "https://eu1.make.test/", apiToken: "fake-token", teamId: 42, fetch }), calls };
}

test("lists scenarios with teamId pagination and fetches a single scenario", async () => {
  const { scenarios } = fixture("scenarios.json");
  const { api, calls } = make({
    "GET /api/v2/scenarios": (url) => ({ scenarios: Number(new URL(url).searchParams.get("pg[offset]")) === 0 ? scenarios : [] }),
    "GET /api/v2/scenarios/110534": { scenario: scenarios[0] },
  });
  const list = await api.listScenarios({ limit: 2 });
  assert.deepEqual(list.map((s) => [s.id, s.active, s.teamId]), [["110534", true, "42"], ["569300", false, "42"]]);
  assert.equal(calls[0].headers.Authorization, "Token fake-token");
  assert.equal(new URL(calls[0].url).searchParams.get("teamId"), "42");
  assert.equal((await api.getScenario("110534")).name, "Renewal reminder");
});

test("gets and updates a scenario blueprint", async () => {
  const bpFixture = fixture("blueprint-110534.json");
  const { scenarios } = fixture("scenarios.json");
  const { api, calls } = make({ "GET /api/v2/scenarios/110534/blueprint": bpFixture, "PATCH /api/v2/scenarios/110534": { scenario: scenarios[0] } });
  const bp = await api.getBlueprint("110534");
  assert.deepEqual([bp.name, bp.flow.length], ["Renewal reminder", 2]);
  await api.updateBlueprint("110534", bp);
  assert.equal(calls[1].body.blueprint, JSON.stringify(bp));
});

test("lists executions, normalises Make status codes and errors, and filters by status", async () => {
  const { api } = make({ "GET /api/v2/scenarios/110534/logs": fixture("executions-110534.json") });
  const all = await api.listExecutions("110534");
  assert.deepEqual(all.map((e) => [e.id, e.status]), [["exec-901", "error"], ["exec-900", "success"]]);
  assert.deepEqual(all[0].error, { module: "2", message: "Missing value of required parameter 'subscription_id'" });
  assert.deepEqual((await api.listExecutions("110534", { status: "error", limit: 5 })).map((e) => e.id), ["exec-901"]);
});

test("surfaces Make API errors with status and body", async () => {
  const { api } = make({});
  await assert.rejects(api.getScenario("nope"), /make GET \/api\/v2\/scenarios\/nope failed: 404 not found/);
});
