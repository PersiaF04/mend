import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { versionInfo } from "../version.ts";
import { issueSession } from "../auth/session.ts";
import { createHandler, type ApiStore } from "./app.ts";
import { EventHub } from "./sse.ts";
import { FixSchema, type Fix } from "../core/types.ts";

const shipped: unknown[] = [];
const store: ApiStore = {
  workflows: async () => [{ id: "wf-1" }],
  impacts: async (f) => [{ workflowId: "wf-1", severity: "high", changeId: f?.changeId ?? "any" }],
  change: async (id) => (id === "chg-stripe-basil" ? { _id: id, vendor: "stripe" } : null),
  failure: async (id) => (id === "f-1" ? { id } : null),
  proof: async () => null,
  shipChange: async (body) => (shipped.push(body), { id: "c-1" }),
  ping: async () => {
    if (!up) throw new Error("db down");
  },
};
let up = true;

const auth = { authorization: "Bearer s3cret" };
const env = { MEND_SESSION_SECRET: "x".repeat(32) };

async function withServer(fn: (base: string, hub: EventHub) => Promise<void>, extra: Partial<Parameters<typeof createHandler>[0]> = {}): Promise<void> {
  const hub = new EventHub();
  const server: Server = createServer(createHandler({ store, hub, triggerToken: "s3cret", env, log: () => {}, ...extra }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`, hub);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

test("serves REST reads to a session or the token", () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/api/workflows`, { headers: auth });
    assert.deepEqual(await res.json(), [{ id: "wf-1" }]);
    const cookie = issueSession({ uid: "demo", login: "demo", ws: "ws-1" }, env.MEND_SESSION_SECRET).split(";")[0]!;
    assert.equal((await fetch(`${base}/api/failures/f-1`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${base}/api/proofs/nope`, { headers: auth })).status, 404);
    assert.deepEqual(await (await fetch(`${base}/api/changes/chg-stripe-basil`, { headers: auth })).json(), { _id: "chg-stripe-basil", vendor: "stripe" });
    assert.equal((await fetch(`${base}/api/changes/nope`, { headers: auth })).status, 404);
    assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
  }));

test("#204: anonymous reads are refused, and a forged cookie is not a session", () =>
  withServer(async (base) => {
    for (const path of ["/api/workflows", "/api/impacts", "/api/failures/f-1", "/api/proofs/p", "/api/events", "/api/search?q=x"]) {
      assert.equal((await fetch(base + path)).status, 401, path);
    }
    const forged = issueSession({ uid: "demo", login: "demo", ws: "ws-1" }, "y".repeat(32)).split(";")[0]!;
    assert.equal((await fetch(`${base}/api/workflows`, { headers: { cookie: forged } })).status, 401);
  }));

test("#291: pipeline reads are scoped to the session's workspace; the token reads all", () => {
  const owned: Record<string, string> = { "wf-a": "ws-a", "f-b": "ws-b", "p-b": "ws-b", "fix-b": "ws-b" };
  const mine = (id: string, ws?: string) => (ws === undefined || owned[id] === ws ? { id } : null);
  const scoped: ApiStore = {
    ...store,
    workflows: async (ws) => Object.keys(owned).filter((id) => id.startsWith("wf-") && mine(id, ws)).map((id) => ({ id })),
    impacts: async (f) => [{ ws: f?.ws ?? "all" }],
    failure: async (id, ws) => mine(id, ws),
    proof: async (id, ws) => mine(id, ws),
    fix: async (id, ws) => mine(id, ws),
  };
  return withServer(async (base) => {
    const cookie = issueSession({ uid: "u-a", login: "a", ws: "ws-a" }, env.MEND_SESSION_SECRET).split(";")[0]!;
    const get = (path: string, headers: Record<string, string> = { cookie }) => fetch(base + path, { headers });
    assert.deepEqual(await (await get("/api/workflows")).json(), [{ id: "wf-a" }]);
    assert.deepEqual(await (await get("/api/impacts")).json(), [{ ws: "ws-a" }]);
    assert.equal((await get("/api/failures/f-b")).status, 404);
    assert.equal((await get("/api/proofs/p-b")).status, 404);
    assert.equal((await get("/api/proofs/p-b", auth)).status, 200);
    // #924: a fix from another workspace is a 404; the token reads it.
    assert.equal((await get("/api/fixes/fix-b")).status, 404);
    assert.deepEqual(await (await get("/api/fixes/fix-b", auth)).json(), { id: "fix-b" });
    assert.equal((await get("/api/fixes/fix-b", {})).status, 401);
  }, { store: scoped });
});

test("#204: CORS echoes only the configured origin, never *", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/workflows`, { headers: { ...auth, origin: "https://evil.example" } });
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  });
  await withServer(async (base) => {
    const ok = await fetch(`${base}/healthz`, { headers: { origin: "https://mend.example" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "https://mend.example");
    const no = await fetch(`${base}/healthz`, { headers: { origin: "https://evil.example" } });
    assert.equal(no.headers.get("access-control-allow-origin"), null);
  }, { corsOrigin: "https://mend.example" });
  await withServer(async (base) => {
    const star = await fetch(`${base}/healthz`, { headers: { origin: "https://evil.example" } });
    assert.equal(star.headers.get("access-control-allow-origin"), null);
  }, { corsOrigin: "*" });
});

const OOPS = "something went wrong on our side; quote this reqId if it keeps happening";

test("#204: a 500 and /readyz hide the internal error text", () =>
  withServer(async (base) => {
    up = false;
    assert.deepEqual(await (await fetch(`${base}/readyz`)).json(), { ok: false, error: "database unreachable" });
    up = true;
    const res = await fetch(`${base}/api/workflows`, { headers: auth });
    assert.equal(res.status, 500);
    const reqId = res.headers.get("x-request-id");
    assert.match(reqId ?? "", /^[0-9a-f-]{36}$/);
    assert.deepEqual(await res.json(), { error: "internal", message: OOPS, reqId });
  }, { store: { ...store, workflows: async () => { throw new Error("connect ECONNREFUSED 10.0.0.7:27017"); } } }));

test("#163: a request id is kept from x-request-id, else made, and the 500 log carries it with the stack", async () => {
  const logged: Array<[string, string, Record<string, unknown>]> = [];
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/workflows`, { headers: { ...auth, "x-request-id": "rehearsal-7" } });
    assert.equal(res.headers.get("x-request-id"), "rehearsal-7");
    assert.deepEqual(await res.json(), { error: "internal", message: OOPS, reqId: "rehearsal-7" });
    const bad = await fetch(`${base}/healthz`, { headers: { "x-request-id": "no spaces <allowed>" } });
    assert.notEqual(bad.headers.get("x-request-id"), "no spaces <allowed>");
    await new Promise((r) => setTimeout(r, 20));
  }, { log: (level, msg, fields) => void logged.push([level, msg, fields ?? {}]), store: { ...store, workflows: async () => { throw new Error("boom"); } } });
  const unhandled = logged.find(([, msg]) => msg === "unhandled")![2];
  assert.equal(unhandled.reqId, "rehearsal-7");
  assert.match(String(unhandled.stack), /boom/);
  assert.ok(logged.some(([, msg, f]) => msg === "request" && f.reqId === "rehearsal-7" && f.status === 500));
});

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
    const res = await fetch(`${base}/api/events`, { headers: auth });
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
    const [imp] = (await (await fetch(`${base}/api/impacts?changeId=chg-stripe-basil`, { headers: auth })).json()) as { changeId: string }[];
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

test("#858: every error is { error: code, message } with the right status", () =>
  withServer(async (base) => {
    const call = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${base}${path}`, init);
      return [res.status, await res.json(), res.headers.get("allow")] as const;
    };
    assert.deepEqual(await call("/api/auth/nope"), [404, { error: "not_found", message: "no API route for GET /api/auth/nope" }, null]);
    assert.deepEqual(await call("/api/proofs/p-9", { headers: auth }), [404, { error: "not_found", message: "nothing with that id here" }, null]);
    assert.deepEqual(await call("/api/workflows"), [401, { error: "unauthorized", message: "sign in first" }, null]);
    assert.deepEqual(await call("/api/changes"), [405, { error: "method_not_allowed", message: "GET /api/changes isn't served; use POST" }, "POST"]);
    const post = (body: string) => call("/api/changes", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body });
    assert.deepEqual(await post("{nope"), [400, { error: "invalid_json", message: "body is not JSON" }, null]);
    assert.deepEqual(await post(`"${"x".repeat(70_000)}"`), [413, { error: "body_too_large", message: "body over 64 KB" }, null]);
    assert.deepEqual(await call("/api/approvals", { headers: auth }), [501, { error: "not_implemented", message: "approvals is not wired yet" }, null]);
  }));

test("#858: asApiError lifts an old { error: sentence } body and leaves the rest alone", async () => {
  const { asApiError } = await import("./errors.ts");
  assert.deepEqual(asApiError(401, { error: "bad webhook secret" }), { error: "unauthorized", message: "bad webhook secret" });
  assert.deepEqual(asApiError(400, { stored: false, error: "body is not JSON" }), { stored: false, error: "bad_request", message: "body is not JSON" });
  assert.deepEqual(asApiError(202, { stored: true }), { stored: true });
  assert.deepEqual(asApiError(200, { error: "n8n unreachable" }), { error: "n8n unreachable" }, "a 200's status text isn't an error");
});

test("#924: GET /api/fixes/:id serves a Fix the /approve page can parse; unknown ids are 404", () => {
  const fix: Fix = {
    _id: "fix-stripe-basil-structural",
    workspaceId: "ws-1",
    workflowId: "wf-1",
    kind: "structural",
    summary: "Read the subscription from its new place",
    searchText: "invoice.subscription stripe basil",
    patches: [{ node: "Post to Slack", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
    createdAt: new Date("2026-12-14T09:00:00Z"),
  };
  const asked: [string, string | undefined][] = [];
  const fixes: ApiStore = { ...store, fix: async (id, ws) => (asked.push([id, ws]), id === fix._id ? fix : null) };
  return withServer(async (base) => {
    const cookie = issueSession({ uid: "u-1", login: "a", ws: "ws-1" }, env.MEND_SESSION_SECRET).split(";")[0]!;
    const res = await fetch(`${base}/api/fixes/${fix._id}`, { headers: { cookie } });
    assert.equal(res.status, 200);
    assert.deepEqual(FixSchema.parse(await res.json()), fix);
    assert.deepEqual(asked.at(-1), [fix._id, "ws-1"]);
    assert.equal((await fetch(`${base}/api/fixes/nope`, { headers: auth })).status, 404);
    assert.deepEqual(asked.at(-1), ["nope", undefined]);
  }, { store: fixes });
});

test("#924: a store without fixes answers 404, not 500", () =>
  withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/fixes/fix-1`, { headers: auth })).status, 404);
  }));
