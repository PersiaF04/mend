import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MEND_URL, resolveBaseUrl } from "../../src/cli/client.ts";
import { runCli } from "../../src/cli/index.ts";

function capture(argv, routes, env = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : undefined });
    const u = new URL(url);
    const res = routes[`${init.method ?? "GET"} ${u.pathname}${u.search}`];
    if (!res) return new Response(JSON.stringify({ error: `unexpected ${u.pathname}` }), { status: 404 });
    return new Response(JSON.stringify(res.body), { status: res.status ?? 200 });
  };
  const out = [], err = [];
  return runCli(argv, { fetch, env, stdout: (s) => out.push(s), stderr: (s) => err.push(s) }).then((code) => ({ code, out: out.join("\n"), err: err.join("\n"), calls }));
}

test("resolveBaseUrl uses localhost default, MEND_URL env, and --url override", () => {
  assert.equal(resolveBaseUrl({}), DEFAULT_MEND_URL);
  assert.equal(resolveBaseUrl({ MEND_URL: "https://mend.example.com///" }), "https://mend.example.com");
  assert.equal(resolveBaseUrl({ MEND_URL: "https://a.test" }, "http://127.0.0.1:4000/"), "http://127.0.0.1:4000");
});

test("scan lists workflows or ships a change with Bearer token", async () => {
  const list = await capture(["scan"], { "GET /api/workflows": { body: [{ _id: "wf-1" }] } });
  assert.equal(list.code, 0);
  assert.equal(list.calls[0].url, "http://localhost:3000/api/workflows");
  assert.deepEqual(JSON.parse(list.out), [{ _id: "wf-1" }]);

  const ship = await capture(["scan", "chg-basil"], { "POST /api/changes/chg-basil/ship": { status: 202, body: { id: "chg-basil" } } }, { MEND_URL: "http://mend.local:8080/", MEND_TRIGGER_TOKEN: "tok-1" });
  assert.equal(ship.code, 0);
  assert.equal(ship.calls[0].url, "http://mend.local:8080/api/changes/chg-basil/ship");
  assert.equal(ship.calls[0].headers.authorization, "Bearer tok-1");
});

test("impacts, prove, approve, and report hit expected HTTP routes", async () => {
  const imp = await capture(["impacts", "chg-1"], { "GET /api/impacts?changeId=chg-1": { body: [{ _id: "imp-1" }] } });
  assert.deepEqual([imp.code, JSON.parse(imp.out)], [0, [{ _id: "imp-1" }]]);

  const pr = await capture(["prove", "wf-1", "--fix", "naive"], { "POST /api/proofs": { status: 201, body: { _id: "p-1", verdict: "red" } } });
  assert.deepEqual([pr.code, pr.calls[0].body], [0, { workflowId: "wf-1", fix: "naive" }]);

  const ap = await capture(["approve", "p-1", "--by", "persia", "--token", "t2"], { "POST /api/approvals": { status: 201, body: { _id: "ap-1" } } });
  assert.deepEqual([ap.code, ap.calls[0].body, ap.calls[0].headers.authorization], [0, { proofId: "p-1", by: "persia" }, "Bearer t2"]);

  const rep = await capture(["report", "chg-1"], {
    "GET /api/workflows": { body: [{ _id: "wf-1" }, { _id: "wf-2" }] },
    "GET /api/impacts?changeId=chg-1": { body: [{ _id: "imp-1" }] },
    "GET /api/approvals": { status: 501, body: { error: "approvals is not wired yet" } },
  });
  assert.equal(rep.code, 0);
  assert.deepEqual(JSON.parse(rep.out), { workflows: 2, impacts: 1, approvals: 0, items: { workflows: [{ _id: "wf-1" }, { _id: "wf-2" }], impacts: [{ _id: "imp-1" }], approvals: [] } });
});

test("CLI handles --help, unknown commands, invalid flags, and HTTP errors", async () => {
  assert.equal((await capture(["--help"], {})).code, 0);
  assert.equal((await capture(["bogus"], {})).code, 1);
  assert.equal((await capture(["prove", "wf-1", "--fix", "magic"], {})).code, 1);
  const denied = await capture(["approve", "p-1"], { "POST /api/approvals": { status: 401, body: { error: "bad trigger token" } } });
  assert.equal(denied.code, 1);
  assert.match(denied.err, /HTTP 401: bad trigger token/);
});
