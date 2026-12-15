import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createHandler, type ApiStore } from "../server/app.ts";
import { EventHub } from "../server/sse.ts";
import { createClient, MendClientError } from "./index.ts";

async function startServer() {
  let lastFilter: { changeId?: string } | undefined;
  const store: ApiStore = {
    async workflows() {
      return [{ _id: "wf-1", platform: "n8n", externalId: "1", client: "Acme", name: "Invoice", version: 1, vendors: ["stripe"], fieldPaths: ["invoice.subscription"], nodes: [] }];
    },
    async impacts(filter) {
      lastFilter = filter;
      return [{ _id: "imp-1", changeId: filter?.changeId ?? "chg-1", workflowId: "wf-1", client: "Acme", platform: "n8n", node: "Map", fieldPath: "invoice.subscription", severity: "high", detectedAt: new Date("2026-12-15T00:00:00Z") }];
    },
    async failure(id) {
      return id === "fail-1" ? { _id: id, runId: "r-1", workflowId: "wf-1", client: "Acme", platform: "n8n", node: "Map", kind: "error", message: "boom", occurredAt: new Date("2026-12-15T00:00:00Z") } : null;
    },
    async proof(id) {
      return id === "proof-1" ? { _id: id, fixId: "fix-1", workflowId: "wf-1", mode: "offline", runs: [], passed: 5, failed: 0, verdict: "green", createdAt: new Date("2026-12-15T00:00:00Z") } : null;
    },
    async shipChange(body) {
      return { id: ((body as { _id?: string })?._id) ?? "chg-new" };
    },
    async ping() {},
  };
  const handler = createHandler({
    store,
    hub: new EventHub(),
    triggerToken: "test-token",
    log: () => {},
    services: {
      search: async () => [],
      prove: async ({ workflowId }) => ({ _id: "proof-new", fixId: "fix-1", workflowId, mode: "offline", runs: [], passed: 5, failed: 0, verdict: "green", createdAt: new Date("2026-12-15T00:00:00Z") }),
      approve: async ({ proofId, by }) => ({ _id: "app-1", fixId: "fix-1", proofId, decision: "approved", by, channel: "app", decidedAt: new Date("2026-12-15T00:00:00Z") }),
      approvals: async () => [],
    },
  });
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, getLastFilter: () => lastFilter, close: () => new Promise<void>((r) => server.close(() => r())) };
}

test("typed client calls GET/POST routes, sends bearer auth, and surfaces MendClientError", async () => {
  const srv = await startServer();
  try {
    const authed = createClient({ baseUrl: srv.baseUrl, token: "test-token" });
    assert.deepEqual(await authed.healthz(), { ok: true });
    assert.equal((await authed.workflows())[0]._id, "wf-1");
    assert.equal((await authed.impacts("chg-basil"))[0].changeId, "chg-basil");
    assert.deepEqual(srv.getLastFilter(), { changeId: "chg-basil" });
    const failure = await authed.failure("fail-1");
    assert.equal(failure._id, "fail-1");
    const occurredAt: string = failure.occurredAt;
    assert.equal(typeof occurredAt, "string");
    assert.equal((await authed.prove({ workflowId: "wf-1", fix: "structural" })).verdict, "green");
    assert.deepEqual(await authed.shipChangeById("chg-basil"), { id: "chg-basil" });
    assert.equal((await authed.approve({ proofId: "proof-1", by: "alice" })).by, "alice");
    assert.equal(authed.eventsUrl(), `${srv.baseUrl}/api/events`);

    const unauthed = createClient({ baseUrl: srv.baseUrl });
    await assert.rejects(() => unauthed.shipChangeById("chg-basil"), (e: unknown) => e instanceof MendClientError && e.status === 401);
    await assert.rejects(() => authed.failure("missing"), (e: unknown) => e instanceof MendClientError && e.status === 404 && e.message === "nothing with that id here");
  } finally {
    await srv.close();
  }
});
