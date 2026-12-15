import { test } from "node:test";
import assert from "node:assert/strict";
import { collections, connect } from "../core/db.ts";
import { workflows } from "../core/fixtures.ts";
import { runScan } from "./run.ts";
import { claimScan, getScan, mongoScanRepo, scans, STALE_MS, waitUntil, type ScanKey } from "./store.ts";

const TEST_URI = process.env.MONGODB_TEST_URI;
const key: ScanKey = { workspaceId: "ws-a", connectionId: "conn-acme-n8n", clientId: "cl-acme-gym", platform: "n8n", source: "sample" };

test("scan store: claim is once per connection, runs to done, scoped by workspace", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(TEST_URI, `mend_scan_${Date.now()}_${Math.floor(Math.random() * 1e6)}`);
  try {
    const demo = workflows().find((w) => w._id === "wf-acme-n8n-send-invoice")!;
    await collections(db).workflows.insertOne({ ...demo, version: 7, workspaceId: "ws-a" });

    const first = await claimScan(db, key);
    const again = await claimScan(db, key);
    assert.equal(first.started, true);
    assert.equal(again.started, false);
    assert.equal(again.scan._id, "scan-conn-acme-n8n");

    const src = { kind: "sample" as const, list: async () => workflows().filter((w) => w.client === "Acme Gym" && w.platform === "n8n").map((w) => ({ ...w, workspaceId: "ws-a" })) };
    await runScan(first.scan._id, "ws-a", src, mongoScanRepo(db, "ws-a"));
    const done = await getScan(db, "ws-a", first.scan._id);
    assert.equal(done?.status, "done");
    assert.deepEqual(done?.stages.map((s) => s.stage), ["queued", "listing", "analyzing", "done"]);
    assert.ok(done?.atRisk.some((r) => r.workflowId === "wf-acme-n8n-send-invoice"));
    assert.equal((await collections(db).workflows.findOne({ _id: demo._id }))?.version, 7, "sample workflows are never overwritten");
    assert.ok((await collections(db).impacts.countDocuments({ workspaceId: "ws-a" })) > 0);
    assert.equal(await getScan(db, "ws-b", first.scan._id), null, "another workspace can't read it");

    // A finished scan can be run again; a stale running one is taken over.
    assert.equal((await claimScan(db, key)).started, true);
    await scans(db).updateOne({ _id: first.scan._id }, { $set: { updatedAt: new Date(Date.now() - STALE_MS - 1000) } });
    assert.equal((await claimScan(db, key)).started, true);
    await assert.rejects(claimScan(db, { ...key, workspaceId: "ws-b" }), /another workspace/);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});

test("waitUntil hands work to the Vercel request context when there is one", async () => {
  const handed: Promise<unknown>[] = [];
  const sym = Symbol.for("@vercel/request-context");
  (globalThis as Record<symbol, unknown>)[sym] = { get: () => ({ waitUntil: (p: Promise<unknown>) => handed.push(p) }) };
  try {
    const work = Promise.resolve(1);
    waitUntil(work);
    assert.equal(handed[0], work);
  } finally {
    delete (globalThis as Record<symbol, unknown>)[sym];
  }
  waitUntil(Promise.reject(new Error("no context: swallowed, not unhandled")));
});
