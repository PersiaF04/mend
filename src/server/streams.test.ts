import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import type { ChangeStreamDocument } from "mongodb";
import { connect } from "../core/db.ts";
import { analyzeChange } from "../impact/analyze.ts";
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import type { StageEvent } from "./sse.ts";
import { failureContext, route, watchStages } from "./streams.ts";

const ev = (coll: string, doc: object, operationType = "insert") =>
  ({ operationType, ns: { db: "mend", coll }, fullDocument: doc }) as unknown as ChangeStreamDocument;

test("route: vendor changes run the analysis, stage writes become SSE events", async () => {
  const events: StageEvent[] = [];
  const shipped: string[] = [];
  const deps = { hub: { publish: (e: StageEvent) => void events.push(e) }, onChange: async (c: { _id: string }) => void shipped.push(c._id) };
  await route(ev("vendor_changes", BASIL), deps);
  await route(ev("impacts", { _id: "i1" }), deps);
  await route(ev("matches", { _id: "m1" }), deps);
  await route(ev("proofs", { _id: "p1" }, "update"), deps);
  await route(ev("approvals", { _id: "a1" }), deps);
  await route(ev("autofix_events", { _id: "af1", step: "auto-applied" }), deps);
  await route(ev("runs", { _id: "r1" }), deps);
  assert.deepEqual(shipped, [BASIL._id]);
  assert.deepEqual(events.map((e) => [e.stage, e.collection]), [
    ["flagged", "impacts"], ["matched", "matches"], ["proved", "proofs"], ["approved", "approvals"], ["autofix", "autofix_events"],
  ]);
});

test("a failed handler logs the collection, document, change id and stack, not just the message", () => {
  const change = { ...ev("vendor_changes", BASIL), documentKey: { _id: BASIL._id } } as unknown as ChangeStreamDocument;
  const ctx = failureContext(change, new Error("analysis blew up"));
  assert.deepEqual([ctx.collection, ctx.docId, ctx.changeId], ["vendor_changes", BASIL._id, BASIL._id]);
  assert.match(String(ctx.error), /analysis blew up\n\s+at /);
  const proof = failureContext(ev("proofs", { _id: "p1", changeId: "chg-1", threadId: "incident-chg-1-1" }), new Error("x"));
  assert.deepEqual([proof.docId, proof.changeId, proof.incidentId], ["p1", "chg-1", "incident-chg-1-1"]);
});

// Change streams need a replica set: Atlas Local in CI. Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("inserting a vendor change flags 7 workflows over the change stream", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 30_000 }, async () => {
  const { client, db } = await connect(uri, `mend_streams_${Date.now()}`);
  const flagged = new Set<string>();
  const stream = watchStages(db, {
    hub: { publish: (e) => void (e.stage === "flagged" && flagged.add((e.doc as { workflowId: string }).workflowId)) },
    onChange: async (change) => void (await analyzeChange(db, change)),
  });
  try {
    await db.collection("workflows").insertMany(WORKFLOWS as never[]);
    await sleep(1000); // let the stream open before the write it must see
    await db.collection("vendor_changes").insertOne(BASIL as never);
    for (let i = 0; i < 100 && flagged.size < 7; i++) await sleep(200);
    assert.equal(flagged.size, 7);
  } finally {
    await stream.close();
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
