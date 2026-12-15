import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { issueSession } from "../auth/session.ts";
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

const secret = "s".repeat(32);

test("service routes: shapes, validation, the token guard and 501 until wired", async () => {
  const server = createServer(createHandler({ store, hub: new EventHub(), triggerToken: "t", services, env: { MEND_SESSION_SECRET: secret }, log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, token?: string, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: "POST", body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : headers });
  const get = (path: string) => fetch(base + path, { headers: { authorization: "Bearer t" } });
  try {
    const { results } = (await (await get("/api/search?q=invoice.subscription")).json()) as { results: any[] };
    assert.equal(results[0].q, "invoice.subscription");
    assert.equal(typeof results[0].scoreDetails, "object");

    assert.equal((await post("/api/proofs", { workflowId: "wf-acme-n8n-send-invoice", fix: "structural" })).status, 401);
    const proof = await post("/api/proofs", { workflowId: "wf-acme-n8n-send-invoice", fix: "structural" }, "t");
    assert.equal(proof.status, 201);
    assert.equal(((await proof.json()) as { passed: number }).passed, 50);
    assert.equal((await post("/api/proofs", { workflowId: "w", fix: "magic" }, "t")).status, 400);

    assert.equal((await post("/api/approvals", { proofId: "proof-1" })).status, 401);
    const approval = (await (await post("/api/approvals", { proofId: "proof-1", by: "persia" }, "t")).json()) as { fixId: string; by: string };
    assert.deepEqual([approval.fixId, approval.by], ["fix-1", "persia"]);
    // #204: a signed-in person is recorded by their login, whatever `by` the body claims.
    const cookie = issueSession({ uid: "github:1", login: "persiaf04", ws: "ws-1" }, secret).split(";")[0]!;
    const mine = (await (await post("/api/approvals", { proofId: "proof-1", by: "someone-else" }, undefined, { cookie })).json()) as { by: string };
    assert.equal(mine.by, "persiaf04");

    assert.equal((await get("/api/approvals")).status, 501);
    assert.equal((await get("/api/failures/f-2/matches")).status, 501);
    assert.equal((await get("/api/incidents/chg-x")).status, 404);
    assert.equal((await post("/api/incidents/chg-x/decision", { approved: true }, "t")).status, 409, "a second decision is a clear 409 (#156)");
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test("POST /api/slack/interactions reaches Slack's handler with the raw body, 501 until wired (#299)", async () => {
  let seen = "";
  const slackInteractions = async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => {
    for await (const chunk of req) seen += chunk;
    res.writeHead(200, { "content-type": "application/json" }).end('{"text":"ok"}');
  };
  for (const [wired, status] of [[{ slackInteractions }, 200], [{}, 501]] as const) {
    const server = createServer(createHandler({ store, hub: new EventHub(), services: wired, log: () => {} }));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const res = await fetch(`${base}/api/slack/interactions`, { method: "POST", body: "payload=%7B%7D", headers: { "content-type": "application/x-www-form-urlencoded" } });
      assert.equal(res.status, status);
    } finally {
      server.close();
    }
  }
  assert.equal(seen, "payload=%7B%7D", "the signature covers the raw body, so nothing reads it first");
});

test("POST /api/approvals/phone approves with a signed link and no token, once; expired or forged is 401 (#299)", async () => {
  const { issuePhoneLink, memoryNonces } = await import("../approve/phoneLink.ts");
  const { phoneApprover } = await import("./phone.ts");
  const key = "k".repeat(32);
  const seen: unknown[] = [];
  const phoneApprove = phoneApprover({ key, nonces: memoryNonces(), approve: async (i) => (seen.push(i), { _id: "ap-phone", ...i }) });
  const link = (ttlMs?: number, k = key) => issuePhoneLink({ fixId: "fix-1", proofId: "proof-1", baseUrl: "https://mend.test", key: k, ttlMs });
  for (const [wired, check] of [[{ phoneApprove }, true], [{}, false]] as const) {
    const server = createServer(createHandler({ store, hub: new EventHub(), triggerToken: "t", services: wired, log: () => {} }));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const post = (body: unknown) =>
      fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/approvals/phone`, { method: "POST", body: JSON.stringify(body) });
    try {
      if (!check) {
        assert.equal((await post({ link: link() })).status, 501);
        continue;
      }
      const good = link();
      const res = await post({ link: good, by: "persia-phone" });
      assert.equal(res.status, 201);
      assert.deepEqual(seen, [{ proofId: "proof-1", by: "persia-phone", channel: "phone" }]);
      assert.equal((await post({ link: good })).status, 409, "a link works once");
      assert.equal((await post({ link: link(-1) })).status, 401, "expired");
      assert.equal((await post({ link: link(undefined, "x".repeat(32)) })).status, 401, "signed with another key");
      assert.equal((await post({ link: good.replace("proof-1", "proof-2") })).status, 401, "tampered ids");
      assert.equal((await post({})).status, 400);
      assert.equal(seen.length, 1);
    } finally {
      server.close();
    }
  }
});

test("a product HttpError(409) thrown from a service route answers 409, not 500 (#293)", async () => {
  const { HttpError } = await import("../product/http.ts");
  const { HttpError: ServerHttpError } = await import("./routes.ts");
  assert.equal(ServerHttpError, HttpError, "one class");
  const wired = { approvals: async () => { throw new HttpError(409, "already_decided", "already decided"); } };
  const server = createServer(createHandler({ store, hub: new EventHub(), triggerToken: "t", services: wired, log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/approvals`, { headers: { authorization: "Bearer t" } });
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: "already_decided", message: "already decided" });
  } finally {
    server.close();
  }
  assert.equal(new HttpError(404, "gone missing").code, "not_found", "the two-argument form still gets a code");
});
