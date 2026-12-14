import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import { BASIL } from "../demo/seed.ts";
import { claim, enqueue, jobId, LEASE_MS, runOnce, waitUntil } from "./jobs.ts";

test("waitUntil hands the work to Vercel's request context, and is a no-op without one", async () => {
  const key = Symbol.for("@vercel/request-context");
  const kept: Promise<unknown>[] = [];
  const g = globalThis as Record<symbol, unknown>;
  waitUntil(Promise.resolve()); // local: nothing to keep alive
  g[key] = { get: () => ({ waitUntil: (p: Promise<unknown>) => kept.push(p) }) };
  try {
    waitUntil(Promise.resolve(1));
    assert.equal(kept.length, 1);
  } finally {
    delete g[key];
  }
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("two instances seeing one shipped change run it exactly once (#155)", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_jobs_${Date.now()}`);
  try {
    let runs = 0;
    const work = async () => void runs++;
    assert.equal(await enqueue(db, BASIL._id), "queued");
    assert.equal(await enqueue(db, BASIL._id), "queued"); // queued twice is still one job
    const ran = await Promise.all([runOnce(db, BASIL, work), runOnce(db, BASIL, work)]);
    assert.deepEqual(ran.sort(), [false, true]);
    assert.equal(runs, 1);
    assert.equal((await db.collection("jobs").findOne({ _id: jobId(BASIL._id) } as never))?.status, "done");
    assert.equal(await runOnce(db, BASIL, work), false, "a late stream event finds it done");

    // Re-shipping for a rehearsal queues it again.
    await enqueue(db, BASIL._id);
    assert.equal(await runOnce(db, BASIL, work), true);
    assert.equal(runs, 2);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});

test("a running job is not re-queued, and an expired lease can be claimed again", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_jobs_lease_${Date.now()}`);
  try {
    await enqueue(db, "chg-x");
    const t0 = new Date();
    assert.ok(await claim(db, "chg-x", t0));
    assert.equal(await enqueue(db, "chg-x"), "running");
    assert.equal(await claim(db, "chg-x", t0), null, "held while the lease lasts");
    const later = new Date(t0.getTime() + LEASE_MS + 1);
    assert.equal((await claim(db, "chg-x", later))?.attempts, 2, "a killed function's job is resumable");
    const boom = { ...BASIL, _id: "chg-y" };
    assert.equal(await runOnce(db, boom, async () => {}), false, "nothing queued, nothing to run");
    await enqueue(db, boom._id);
    await assert.rejects(runOnce(db, boom, async () => Promise.reject(new Error("boom"))), /boom/);
    assert.equal((await db.collection("jobs").findOne({ _id: jobId("chg-y") } as never))?.error, "boom");
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
