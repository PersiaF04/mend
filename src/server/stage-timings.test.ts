// #538: a real incident records its stage timings in Atlas, and GET /api/incidents/:id carries them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, ensureIndexes, waitForSearchIndexes } from "../core/db.ts";
import { BASIL, WORKFLOWS } from "../impact/fixture.ts";
import { recordIngest } from "../obs/stages.ts";
import { wire } from "./wire.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("#538: the incident API carries stageTimings from ingest to the approval", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 90_000 }, async () => {
  const dbName = `mend_timings_${Date.now()}`;
  const { client, db } = await connect(uri, dbName);
  const wired = await wire(db, { uri, dbName, log: () => {}, env: {} });
  try {
    if ((await ensureIndexes(db)).search) await waitForSearchIndexes(db);
    await db.collection("workflows").insertMany(WORKFLOWS as never[]);
    await db.collection("stage_timings").insertOne({ _id: BASIL._id, stages: { impact: { startedAt: new Date(0) } } } as never); // a past rehearsal
    const now = Date.now();
    await recordIngest(db, BASIL._id, { startedAt: new Date(now - 900), endedAt: new Date(now - 800) });
    const { incident } = await wired.orchestrator.onChange(BASIL);
    const proofId = (incident?.pending as { proof: { _id: string } }).proof._id;
    await wired.services.approve!({ proofId, by: "e2e" });
    await new Promise((r) => setTimeout(r, 300)); // timing writes are fire-and-forget
    const { stageTimings: t } = (await wired.services.incident!(BASIL._id)) as { stageTimings: { stages: { stage: string; ms?: number }[]; provenInMs?: number } };
    assert.deepEqual(t.stages.map((s) => s.stage), ["ingest", "impact", "investigate", "match", "fix", "proof", "approve"]);
    assert.ok(t.stages.every((s) => typeof s.ms === "number"));
    assert.ok(t.provenInMs! > 0 && t.provenInMs! < 60_000, "the past rehearsal's start was forgotten");
  } finally {
    await wired.close();
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
