import { test } from "node:test";
import assert from "node:assert/strict";
import { runOk } from "./watch.ts";
import { sampleDocs } from "./sample.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

test("sample docs (#855): 2 clients, all stamped, one success-but-garbage run", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const d = sampleDocs("ws_a", now);
  assert.deepEqual([d.clients.length, d.workflows.length, d.runs.length], [2, 6, 84]);
  for (const doc of [...d.clients, ...d.workflows, ...d.runs]) assert.deepEqual([doc.workspaceId, doc.sample], ["ws_a", true]);
  assert.equal(new Set(d.runs.map((r) => r._id)).size, 84, "run ids are unique");
  assert.ok(d.runs.every((r) => r.startedAt <= now));
  assert.deepEqual(d.runs.filter((r) => !runOk(r)).map((r) => r.outputText), ["Paid: Harbor Bakery · £undefined"]);
  assert.notEqual(sampleDocs("ws_b", now).workflows[0]!._id, d.workflows[0]!._id, "ids are per workspace");
});

test("POST /api/workspaces {sample: true} seeds; DELETE /api/workspaces/sample removes it (#855)", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const ada = await cookieFor("github:1");
    const plain = await p.call("POST", "/api/workspaces", { name: "Plain" }, ada);
    assert.equal(plain.json.sample, undefined);
    const made = await p.call("POST", "/api/workspaces", { name: "Brightside", sample: true }, ada);
    assert.equal(made.status, 201);
    assert.deepEqual(made.json.sample, { clients: 2, workflows: 6, runs: 84 });
    const ws = made.json._id;
    assert.equal(await p.db.collection("clients").countDocuments({ workspaceId: ws, sample: true }), 2);
    assert.equal(await p.db.collection("workflows").countDocuments({ workspaceId: ws, sample: true }), 6);
    assert.equal(await p.db.collection("runs").countDocuments({ workspaceId: ws, sample: true }), 84);
    assert.equal(await p.db.collection("workflows").countDocuments({ workspaceId: plain.json._id }), 0, "no sample unless asked");

    // Only an owner removes it, and only the sample docs go.
    await p.db.collection("clients").insertOne({ _id: "cl-real", workspaceId: ws, name: "Real Co", createdAt: new Date() } as never);
    await p.db.collection("members").insertOne({ _id: "m-v", workspaceId: ws, userId: "github:2", login: "v", role: "viewer", joinedAt: new Date() } as never);
    assert.equal((await p.call("DELETE", "/api/workspaces/sample", undefined, await cookieFor("github:2", ws))).status, 403);
    const gone = await p.call("DELETE", "/api/workspaces/sample", undefined, made.cookie);
    assert.deepEqual(gone.json, { removed: { clients: 2, workflows: 6, runs: 84 } });
    assert.equal(await p.db.collection("runs").countDocuments({ workspaceId: ws }), 0);
    assert.deepEqual((await p.db.collection("clients").find({ workspaceId: ws }).toArray()).map((c) => c._id), ["cl-real"]);
    assert.deepEqual((await p.call("DELETE", "/api/workspaces/sample", undefined, made.cookie)).json, { removed: { clients: 0, workflows: 0, runs: 0 } });
  } finally {
    await p.close();
  }
});
