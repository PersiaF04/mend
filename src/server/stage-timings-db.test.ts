// #798: stageTimings() reads the first (person-approved) and second (auto-applied from memory) fixes from Atlas docs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTIONS, connect } from "../core/db.ts";
import { STAGE_TIMINGS } from "../obs/stages.ts";
import { stageTimings } from "./stage.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("#798: stageTimings pairs the approved incident with the next auto-applied break", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_stage_timings_${Date.now()}`);
  const T = (s: number) => new Date(Date.UTC(2026, 11, 15, 19, 0, s));
  try {
    assert.deepEqual(await stageTimings(db), {});
    await db.collection(COLLECTIONS.approvals).insertMany([
      { _id: "ap-1", fixId: "fix-basil", proofId: "proof-1", decision: "approved", by: "Persia", channel: "phone", decidedAt: T(38), appliedAt: T(41) },
      { _id: "ap-auto", fixId: "fix-basil@wf-bloom", proofId: "proof-2", decision: "approved", by: "mend", channel: "auto", decidedAt: T(57), appliedAt: T(58) },
    ] as never[]);
    await db.collection(COLLECTIONS.incidents).insertOne({ _id: "chg-live-1", threadId: "t1", proofId: "proof-1", at: T(30) } as never);
    await db.collection(STAGE_TIMINGS).insertOne({ _id: "chg-live-1", stages: { ingest: { startedAt: T(1), endedAt: T(2) } } } as never);
    await db.collection(COLLECTIONS.failures).insertOne({ _id: "f-second-1", occurredAt: T(50) } as never);
    await db.collection(COLLECTIONS.autofixEvents).insertMany([
      { _id: "autofix-f-old-auto-applied", step: "auto-applied", failureId: "f-old", matchedFixId: "fix-x", method: "rankFusion", at: T(5) }, // before the approval: a rehearsal
      { _id: "autofix-f-second-1-auto-applied", step: "auto-applied", failureId: "f-second-1", matchedFixId: "fix-basil", approvalId: "ap-auto", method: "app-rrf", queryMs: 212, at: T(58) },
    ] as never[]);
    assert.deepEqual(await stageTimings(db), {
      first: { incidentId: "chg-live-1", detectedAt: T(1).toISOString(), verifiedAt: T(41).toISOString(), approvedBy: "Persia" },
      second: { incidentId: "f-second-1", detectedAt: T(50).toISOString(), verifiedAt: T(58).toISOString(), fromMemory: true, fixId: "fix-basil", method: "app-rrf", queryMs: 212 },
    });
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
