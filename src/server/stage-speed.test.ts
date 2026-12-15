// #860: /api/stage/status reads its timings in 2 round trips (not one pair per approval) and shares them for 3 s.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTIONS, INDEXES, connect } from "../core/db.ts";
import { STAGE_TIMINGS } from "../obs/stages.ts";
import { spyDb } from "../product/testkit.ts";
import { cachedStageTimings, stageTimings } from "./stage.ts";

const uri = process.env.MONGODB_TEST_URI;
const keys = (name: string) => (INDEXES[name] ?? []).map((i) => JSON.stringify(i.key));

test("the stage status queries have their indexes declared", () => {
  assert.ok(keys(COLLECTIONS.autofixEvents).includes(JSON.stringify({ step: 1, at: 1 })));
  assert.ok(keys(COLLECTIONS.incidents).includes(JSON.stringify({ proofId: 1, at: -1 })));
});

test("stageTimings skips approvals without an incident in one aggregation; the cache holds 3 s", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db: real } = await connect(uri, `mend_stage_speed_${Date.now()}`);
  const { db, ops } = spyDb(real);
  const T = (s: number) => new Date(Date.UTC(2026, 11, 15, 19, 0, s));
  try {
    // Four newer approvals have no incident (rehearsals); only the oldest of the five does.
    await real.collection(COLLECTIONS.approvals).insertMany([
      ...[1, 2, 3, 4].map((i) => ({ _id: `ap-r${i}`, proofId: `proof-r${i}`, decision: "approved", by: "Persia", channel: "phone", decidedAt: T(40 - i) })),
      { _id: "ap-1", proofId: "proof-1", decision: "approved", by: "Persia", channel: "phone", decidedAt: T(30), appliedAt: T(31) },
      { _id: "ap-auto", proofId: "proof-2", decision: "approved", by: "mend", channel: "auto", decidedAt: T(57), appliedAt: T(58) },
    ] as never[]);
    await real.collection(COLLECTIONS.incidents).insertMany([
      { _id: "chg-old", proofId: "proof-1", at: T(10) },
      { _id: "chg-live", proofId: "proof-1", at: T(20) },
    ] as never[]);
    await real.collection(STAGE_TIMINGS).insertOne({ _id: "chg-live", stages: { ingest: { startedAt: T(2) } } } as never);
    await real.collection(COLLECTIONS.failures).insertOne({ _id: "f-2", occurredAt: T(50) } as never);
    await real.collection(COLLECTIONS.autofixEvents).insertOne({ _id: "e-2", step: "auto-applied", failureId: "f-2", matchedFixId: "fix-1", approvalId: "ap-auto", method: "rankFusion", at: T(58) } as never);
    const want = {
      first: { incidentId: "chg-live", detectedAt: T(2).toISOString(), verifiedAt: T(31).toISOString(), approvedBy: "Persia" },
      second: { incidentId: "f-2", detectedAt: T(50).toISOString(), verifiedAt: T(58).toISOString(), fromMemory: true, fixId: "fix-1", method: "rankFusion" },
    };
    assert.deepEqual(await stageTimings(db), want);
    assert.deepEqual(ops, ["approvals.aggregate", "autofix_events.aggregate"], "two round trips");
    ops.length = 0;
    assert.deepEqual(await cachedStageTimings(db, undefined, 1_000), want);
    assert.deepEqual(await cachedStageTimings(db, undefined, 3_999), want);
    assert.equal(ops.length, 2, "the second call within 3 s reads nothing");
    await cachedStageTimings(db, undefined, 4_000);
    assert.equal(ops.length, 4, "after 3 s it reads again");
  } finally {
    await real.dropDatabase().catch(() => {});
    await client.close();
  }
});
