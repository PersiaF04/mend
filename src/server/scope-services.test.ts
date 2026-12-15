// #291 step 5: the service routes read only the session's workspace. Over HTTP the route hands
// the service the session's workspace; against Atlas each service keeps another workspace out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { FakeVoyage } from "../adapters/fakes.ts";
import { stubPorts } from "../agent/ports.ts";
import { issueSession } from "../auth/session.ts";
import { connect, ensureIndexes, waitForSearchIndexes } from "../core/db.ts";
import { rememberFix } from "../memory/remember.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { createHandler, type ApiStore } from "./app.ts";
import { EventHub } from "./sse.ts";
import { wire } from "./wire.ts";

const store = { workflows: async () => [], impacts: async () => [], failure: async () => null, proof: async () => null, shipChange: async () => ({ id: "c" }), ping: async () => {} } satisfies ApiStore;
const secret = "s".repeat(32);

test("#291: search, failure matches, approvals and the incident get the session's workspace; a token script is unscoped", async () => {
  const seen: Array<[string, string | undefined]> = [];
  const services = {
    search: async (_q: string, ws?: string) => (seen.push(["search", ws]), []),
    failureMatches: async (_id: string, ws?: string) => (seen.push(["matches", ws]), []),
    approvals: async (ws?: string) => (seen.push(["approvals", ws]), []),
    incident: async (_id: string, ws?: string) => (seen.push(["incident", ws]), {}),
  };
  const server = createServer(createHandler({ store, hub: new EventHub(), triggerToken: "t", services, env: { MEND_SESSION_SECRET: secret }, log: () => {} }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const cookie = issueSession({ uid: "github:2", login: "b", ws: "ws-b" }, secret).split(";")[0]!;
  const paths = ["/api/search?q=x", "/api/failures/f-1/matches", "/api/approvals", "/api/incidents/chg-1"];
  try {
    for (const p of paths) assert.equal((await fetch(base + p, { headers: { cookie } })).status, 200, p);
    for (const p of paths) assert.equal((await fetch(base + p, { headers: { authorization: "Bearer t" } })).status, 200, p);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
  assert.deepEqual(seen, [["search", "ws-b"], ["matches", "ws-b"], ["approvals", "ws-b"], ["incident", "ws-b"], ["search", undefined], ["matches", undefined], ["approvals", undefined], ["incident", undefined]]);
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("#291: a second workspace never sees the first one's fixes, failures, approvals or incidents", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 90_000 }, async () => {
  const dbName = `mend_scope_${Date.now()}`;
  const { client, db } = await connect(uri, dbName);
  const wired = await wire(db, { uri, dbName, log: () => {}, env: {} });
  try {
    if ((await ensureIndexes(db)).search) await waitForSearchIndexes(db);
    const fix = await stubPorts.fix(await stubPorts.investigate("chg-a", []), [], []);
    const fixes = db.collection("fixes") as never;
    await rememberFix({ ...fix, _id: "fix-a", workflowId: "wf-a", workspaceId: "ws-a" }, { fixes, embedder: new FakeVoyage(), timeoutMs: 30_000 });
    await rememberFix({ ...fix, _id: "fix-b", workflowId: "wf-b", workspaceId: "ws-b" }, { fixes, embedder: new FakeVoyage(), timeoutMs: 30_000 });
    const ids = (r: unknown[]) => r.map((f) => (f as { _id: string })._id).sort();
    assert.ok(ids(await wired.services.search!(fix.searchText)).includes("fix-a"), "a token script searches every workspace");
    assert.deepEqual(ids(await wired.services.search!(fix.searchText, "ws-b")), ["fix-b"]);

    await db.collection("failures").insertOne({ _id: "failure-a", workflowId: "wf-a", workspaceId: "ws-a", message: "x", occurredAt: new Date() } as never);
    await assert.rejects(wired.services.failureMatches!("failure-a", "ws-b"), { status: 404 });

    const ap = (id: string, workspaceId?: string) => ({ _id: id, fixId: "f", proofId: "p", decision: "approved", by: "x", channel: "app", decidedAt: new Date(), ...(workspaceId && { workspaceId }) });
    await db.collection("approvals").insertMany([ap("ap-a", "ws-a"), ap("ap-b", "ws-b"), ap("ap-demo")] as never[]);
    assert.deepEqual(ids(await wired.services.approvals!("ws-b")), ["ap-b"]);
    assert.deepEqual(ids(await wired.services.approvals!(DEMO_WORKSPACE_ID)), ["ap-demo"], "unstamped is the demo's");
    assert.equal((await wired.services.approvals!()).length, 3);

    await db.collection("incidents").insertOne({ _id: "chg-a", threadId: "t-a", workspaceId: "ws-a", at: new Date() } as never);
    await assert.rejects(wired.services.incident!("chg-a", "ws-b"), { name: "UnknownIncident" });
  } finally {
    await wired.close();
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
