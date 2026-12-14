import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createHandler, type ApiStore } from "./app.ts";
import { EventHub } from "./sse.ts";

const store = { workflows: async () => [], impacts: async () => [], failure: async () => null, proof: async () => null, shipChange: async () => ({ id: "c" }), ping: async () => {} } satisfies ApiStore;
const services = {
  search: async (q: string) => [{ _id: "fix-1", q, scoreDetails: { label: "lexical #1 · semantic #2 → fused #1" } }],
  prove: async (i: { workflowId: string; fix: string }) => ({ _id: "proof-1", ...i, total: 50, passed: 50, red: [] }),
  approve: async (i: { proofId: string; by: string }) => ({ _id: "ap-1", fixId: "fix-1", ...i }),
  incident: async (id: string) => {
    throw Object.assign(new Error(`no incident for change ${id}`), { name: "UnknownIncident" });
  },
  decide: async (id: string) => {
    throw Object.assign(new Error(`incident ${id} was already decided`), { name: "AlreadyDecided" });
  },
};

test("service routes: shapes, validation, the token guard and 501 until wired", async () => {
  const server = createServer(createHandler({ store, hub: new EventHub(), triggerToken: "t", services, log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, token?: string) =>
    fetch(base + path, { method: "POST", body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {} });
  try {
    const { results } = (await (await fetch(`${base}/api/search?q=invoice.subscription`)).json()) as { results: any[] };
    assert.equal(results[0].q, "invoice.subscription");
    assert.equal(typeof results[0].scoreDetails, "object");

    const proof = await post("/api/proofs", { workflowId: "wf-acme-n8n-send-invoice", fix: "structural" });
    assert.equal(proof.status, 201);
    assert.equal(((await proof.json()) as { passed: number }).passed, 50);
    assert.equal((await post("/api/proofs", { workflowId: "w", fix: "magic" })).status, 400);

    assert.equal((await post("/api/approvals", { proofId: "proof-1" })).status, 401);
    const approval = (await (await post("/api/approvals", { proofId: "proof-1", by: "persia" }, "t")).json()) as { fixId: string; by: string };
    assert.deepEqual([approval.fixId, approval.by], ["fix-1", "persia"]);

    assert.equal((await fetch(`${base}/api/approvals`)).status, 501);
    assert.equal((await fetch(`${base}/api/failures/f-2/matches`)).status, 501);
    assert.equal((await fetch(`${base}/api/incidents/chg-x`)).status, 404);
    assert.equal((await post("/api/incidents/chg-x/decision", { approved: true }, "t")).status, 409, "a second decision is a clear 409 (#156)");
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
