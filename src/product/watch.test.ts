import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";
import { outputText, runOk, type WatchSummary } from "./watch.ts";

const NOW = new Date("2026-12-15T19:04:30Z");
const sent = (text: string) => [{ node: "Compose alert", input: [{}], output: [{ text }] }];

test("the message Mend read, and whether it was right (#705)", () => {
  assert.equal(outputText({ steps: sent("Renewal due: Acme Gym · $1,200.00") }), "Renewal due: Acme Gym · $1,200.00");
  assert.equal(outputText({ steps: [{ node: "Map", input: null, output: { invoiceId: "in_1", amount: 5 } }] }), null);
  assert.equal(runOk({ status: "success", steps: sent("Renewal due: Acme Gym") }), true);
  assert.equal(runOk({ status: "success", steps: sent("Renewal due: undefined · $1,200.00") }), false);
  assert.equal(runOk({ status: "error", steps: [] }), false);
});

test("GET /api/watch/summary: today's checks for the session's workspace only", { skip: !TEST_URI && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const p = await startProduct({ now: () => NOW });
  try {
    const wf = (id: string, ws: string) => ({ _id: id, workspaceId: ws, platform: "n8n", externalId: id, client: "Acme Gym", name: `Flow ${id}`, version: 1, vendors: [], fieldPaths: [], nodes: [] });
    await p.db.collection("workflows").insertMany([wf("w1", "ws-a"), wf("w2", "ws-a"), wf("w3", "ws-a"), wf("wx", "ws-b")] as never[]);
    const run = (id: string, workflowId: string, ws: string, at: string, text: string, seeded = false) => ({
      _id: id, workspaceId: ws, workflowId, client: "Acme Gym", platform: "n8n", startedAt: new Date(at), status: "success", steps: sent(text), ...(seeded && { seeded }),
    });
    await p.db.collection("runs").insertMany([
      run("r0", "w1", "ws-a", "2026-12-14T23:00:00Z", "Renewal due: Northwind Dental · $480.00", true),
      run("r1", "w1", "ws-a", "2026-12-15T19:03:00Z", "Renewal due: Acme Gym · $1,200.00"),
      run("r2", "w2", "ws-a", "2026-12-15T19:04:03Z", "Renewal due: undefined · $1,200.00"),
      run("rx", "wx", "ws-b", "2026-12-15T19:04:20Z", "another agency's message"),
    ] as never[]);
    await p.db.collection("failures").insertOne({ _id: "f2", workspaceId: "ws-a", runId: "r2", workflowId: "w2", occurredAt: new Date("2026-12-15T19:04:03Z") } as never);
    await p.db.collection("members").insertOne({ _id: "m1", workspaceId: "ws-a", userId: "github:1", login: "a", role: "viewer", joinedAt: NOW } as never);
    const s = (await p.call("GET", "/api/watch/summary", undefined, await cookieFor("github:1", "ws-a"))).json as WatchSummary;
    assert.deepEqual([s.runsCheckedToday, s.outputsCheckedToday, s.wrongToday, s.lastCheckedAt], [2, 2, 1, "2026-12-15T19:04:03.000Z"]);
    assert.deepEqual(s.recent.map((r) => [r.runId, r.workflow, r.outputText, r.ok, r.seeded]), [
      ["r2", "Flow w2", "Renewal due: undefined · $1,200.00", false, false],
      ["r1", "Flow w1", "Renewal due: Acme Gym · $1,200.00", true, false],
      ["r0", "Flow w1", "Renewal due: Northwind Dental · $480.00", true, true],
    ]);
    assert.deepEqual([s.healthy, s.unknown, s.broken, s.seeded], [1, 1, 1, true]);
    // #809: each workflow's thread is its own recent runs, oldest→newest; ws-b's never leak in.
    assert.deepEqual(Object.keys(s.threads).sort(), ["w1", "w2"]);
    assert.deepEqual(s.threads.w1?.map((r) => r.runId), ["r0", "r1"]);
    assert.deepEqual(s.threads.w2?.map((r) => [r.runId, r.ok]), [["r2", false]]);
    assert.equal((await p.call("GET", "/api/watch/summary")).status, 401);
  } finally {
    await p.close();
  }
});
