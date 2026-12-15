import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";

test("GET /api/clients/:id/report is workspace-scoped and validates the month", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ now: () => new Date("2026-12-14T20:00:00Z") });
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"));
    const [a, ws] = [made.cookie, made.json._id];
    const b = (await p.call("POST", "/api/workspaces", { name: "Agency B" }, await cookieFor("github:2"))).cookie;
    const acme = (await p.call("POST", "/api/clients", { name: "Acme Gym" }, a)).json;
    await p.db.collection("workflows").insertMany([
      { _id: "wf-a", workspaceId: ws, platform: "n8n", externalId: "1", client: "Acme Gym", name: "Send invoice", version: 1, vendors: [], fieldPaths: [], nodes: [] },
      { _id: "wf-other", workspaceId: "ws-elsewhere", platform: "n8n", externalId: "2", client: "Acme Gym", name: "Not ours", version: 1, vendors: [], fieldPaths: [], nodes: [] },
    ] as never[]);
    await p.db.collection("runs").insertMany([
      { _id: "r1", workflowId: "wf-a", client: "Acme Gym", platform: "n8n", startedAt: new Date("2026-12-02T09:00:00Z"), status: "success", steps: [] },
      { _id: "r2", workflowId: "wf-other", client: "Acme Gym", platform: "n8n", startedAt: new Date("2026-12-02T09:00:00Z"), status: "success", steps: [] },
    ] as never[]);

    const r = await p.call("GET", `/api/clients/${acme._id}/report`, undefined, a);
    assert.equal(r.status, 200);
    assert.equal(r.json.month, "2026-12", "defaults to this month");
    assert.equal(r.json.client.name, "Acme Gym");
    assert.deepEqual([r.json.stats.workflowsWatched, r.json.stats.runsWatched], [1, 1], "another workspace's workflow isn't counted");
    assert.equal((await p.call("GET", `/api/clients/${acme._id}/report?month=2026-11`, undefined, a)).json.stats.runsWatched, 0);
    assert.equal((await p.call("GET", `/api/clients/${acme._id}/report?month=2026-13`, undefined, a)).status, 400);
    assert.equal((await p.call("GET", `/api/clients/${acme._id}/report`, undefined, b)).status, 404, "B can't read A's report");
    assert.equal((await p.call("GET", `/api/clients/${acme._id}/report`)).status, 401);
  } finally {
    await p.close();
  }
});
