import { test } from "node:test";
import assert from "node:assert/strict";
import { incidentThreadId } from "../../agent/thread.ts";
import { DEMO_WORKSPACE_ID } from "../demo.ts";
import { lifecycleProduct } from "./testkit.ts";

test("DELETE /api/workspace: owner only, confirm by name, cascade, one tombstone (#375)", { timeout: 120_000 }, async (t) => {
  const p = await lifecycleProduct();
  if (!p) return t.skip("no MONGODB_TEST_URI and no mongod binary");
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Brightside" }, await p.cookieFor("github:1"));
    const ws = made.json._id as string;
    const owner = made.cookie!;
    await p.db.collection("members").insertOne({ _id: "m-eng", workspaceId: ws, userId: "github:2", login: "eng", role: "engineer", joinedAt: new Date() } as never);
    await p.db.collection("fixes").insertMany([{ _id: "f1", workspaceId: ws }, { _id: "f2", workspaceId: "ws_other" }] as never);
    await p.db.collection("run_daily").insertOne({ day: new Date(), meta: { workspaceId: ws, workflowId: "w" }, runs: 1, failed: 0 });
    await p.db.collection("checkpoints").insertMany([{ thread_id: incidentThreadId("chg", "1", ws) }, { thread_id: incidentThreadId("chg", "2", "ws_other") }]);
    const del = (q: string, cookie?: string) => p.call("DELETE", `/api/workspace${q}`, undefined, cookie);

    assert.equal((await del("?confirm=Brightside")).status, 401);
    assert.equal((await del("?confirm=Brightside", await p.cookieFor("github:2", ws))).status, 403, "an engineer can't");
    assert.equal((await del("", owner)).status, 400, "no confirm");
    assert.equal((await del("?confirm=brightside", owner)).status, 400, "the name must match exactly");
    assert.equal(await p.db.collection("fixes").countDocuments({ workspaceId: ws }), 1, "a refusal deletes nothing");

    const r = await del("?confirm=Brightside", owner);
    assert.equal(r.status, 200);
    assert.ok(r.cookies.some((c) => c === "mend_session="), "the session cookie is cleared");
    assert.deepEqual([r.json.counts.fixes, r.json.counts.members, r.json.counts.workspaces, r.json.counts.checkpoints], [1, 2, 1, 1]);
    assert.equal(await p.db.collection("workspaces").countDocuments({ _id: ws } as never), 0);
    assert.equal(await p.db.collection("run_daily").countDocuments({ "meta.workspaceId": ws }), 0);
    assert.equal(await p.db.collection("fixes").countDocuments({ workspaceId: "ws_other" }), 1, "other workspaces are untouched");
    assert.equal(await p.db.collection("checkpoints").countDocuments(), 1);
    const left = await p.db.collection("audit_events").find({ workspaceId: ws }).toArray();
    assert.equal(left.length, 1, "only the tombstone is left");
    assert.deepEqual([left[0]!.action, left[0]!.actor, left[0]!.target], ["delete", "github:1", { type: "workspace", id: ws }]);
    assert.ok(!JSON.stringify(left[0]).includes("Brightside"), "the tombstone holds counts, not content");

    // The demo workspace is refused even for an owner.
    await p.db.collection("workspaces").insertOne({ _id: DEMO_WORKSPACE_ID, name: "Northlight", slug: "northlight-x", plan: "free", createdAt: new Date() } as never);
    await p.db.collection("members").insertOne({ _id: "m-demo-owner", workspaceId: DEMO_WORKSPACE_ID, userId: "github:9", login: "o", role: "owner", joinedAt: new Date() } as never);
    assert.equal((await del("?confirm=Northlight", await p.cookieFor("github:9", DEMO_WORKSPACE_ID))).status, 403);
    assert.equal(await p.db.collection("workspaces").countDocuments({ _id: DEMO_WORKSPACE_ID } as never), 1);
  } finally {
    await p.close();
  }
});
