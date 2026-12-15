// #951: /api/stage/status carries AutoCua's latest finding for the live change's breaks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { StageInvestigationSchema } from "../core/types.ts";
import { COLLECTIONS, connect } from "../core/db.ts";
import { latestInvestigation, toStageInvestigation } from "./stage.ts";

const T = (s: number) => new Date(Date.UTC(2026, 11, 15, 21, 0, s));
const inv = (id: string, failureId: string, s: number, via = "autocua") =>
  ({ _id: id, failureId, question: "q", answer: `answer ${id}`, sourceUrl: "https://mend.example/vendor/changelog", quote: "moved", via, foundAt: T(s) });

test("toStageInvestigation is the projector's JSON shape, or null", () => {
  const out = toStageInvestigation(inv("i1", "f1", 5) as never);
  assert.deepEqual(out, { answer: "answer i1", sourceUrl: "https://mend.example/vendor/changelog", quote: "moved", via: "autocua", foundAt: T(5).toISOString() });
  assert.deepEqual(StageInvestigationSchema.parse(out), out);
  assert.equal(toStageInvestigation(null), null);
});

const uri = process.env.MONGODB_TEST_URI;
test("latestInvestigation finds the newest finding among the live change's failures, scoped", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_stage_inv_${Date.now()}`);
  try {
    assert.equal(await latestInvestigation(db), null);
    await db.collection(COLLECTIONS.failures).insertMany([
      { _id: "f-first", changeId: "chg-mend-demo-vendor-v2", workspaceId: "ws-a", occurredAt: T(1) },
      { _id: "f-later", changeId: "chg-mend-demo-vendor-v2", workspaceId: "ws-a", occurredAt: T(30) }, // a later report: no investigation of its own
      { _id: "f-other", changeId: "chg-other", workspaceId: "ws-a", occurredAt: T(40) },
    ] as never[]);
    await db.collection(COLLECTIONS.investigations).insertMany([inv("i-old", "f-first", 2, "recorded"), inv("i-new", "f-first", 9), inv("i-x", "f-other", 50)] as never[]);
    assert.equal((await latestInvestigation(db, "ws-a"))?.answer, "answer i-new");
    assert.equal(await latestInvestigation(db, "ws-b"), null);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
