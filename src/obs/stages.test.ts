import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { stubPorts } from "../agent/ports.ts";
import { inIncident, markStage, readStageTimings, recordIngest, startIncidentTimings, timeStage, timedPorts } from "./stages.ts";

/** Just enough of a collection for $min/$max upserts on dotted paths. */
function fakeDb() {
  const docs = new Map<string, Record<string, Record<string, Date>>>();
  const col = {
    async updateOne(f: { _id: string }, u: { $min?: Record<string, Date>; $max?: Record<string, Date>; $set?: Record<string, Record<string, Date>> }) {
      const doc = docs.get(f._id) ?? {};
      for (const [path, v] of Object.entries(u.$set ?? {})) doc[path.split(".")[1]!] = v;
      for (const [op, keep] of [["$min", (a: Date, b: Date) => (b < a ? b : a)], ["$max", (a: Date, b: Date) => (b > a ? b : a)]] as const) {
        for (const [path, at] of Object.entries(u[op] ?? {})) {
          const [, stage, edge] = path.split(".") as [string, string, string];
          const s = (doc[stage] ??= {});
          s[edge] = s[edge] ? keep(s[edge], at) : at;
        }
      }
      docs.set(f._id, doc);
    },
    async replaceOne(f: { _id: string }, d: { stages: Record<string, Record<string, Date>> }) {
      docs.set(f._id, d.stages);
    },
    async findOne(f: { _id: string }) {
      const stages = docs.get(f._id);
      return stages ? { _id: f._id, stages } : null;
    },
  };
  return { collection: () => col } as unknown as Db;
}

const t = (s: number) => new Date(Date.UTC(2026, 11, 15, 20, 15, s));

test("stageTimings are in pipeline order with provenInMs and totalMs", async () => {
  const db = fakeDb();
  await markStage(db, "chg-1", "proof", "start", t(30));
  await markStage(db, "chg-1", "proof", "end", t(41));
  await markStage(db, "chg-1", "ingest", "start", t(0));
  await markStage(db, "chg-1", "ingest", "end", t(1));
  await markStage(db, "chg-1", "ingest", "start", t(5)); // a later retry never moves the start
  await markStage(db, "chg-1", "approve", "start", t(41));
  const out = await readStageTimings(db, "chg-1");
  assert.deepEqual(out.stages.map((s) => [s.stage, s.ms]), [["ingest", 1000], ["proof", 11000], ["approve", undefined]]);
  assert.equal(out.provenInMs, 41_000);
  assert.equal(out.totalMs, 41_000);
  assert.deepEqual(await readStageTimings(db, "nothing"), { stages: [] });
});

test("the agent's ports record investigate → approve against the current incident", async () => {
  const db = fakeDb();
  const ports = timedPorts(stubPorts);
  await inIncident(db, "chg-2", async () => {
    await timeStage("impact", () => ports.impacts("chg-2"));
    const inv = await ports.investigate("chg-2", []);
    const fix = await ports.fix(inv, await ports.similar(inv), []);
    const proof = await ports.prove(fix);
    await ports.decide(fix, proof, { decision: "approved", by: "persia", channel: "app" });
  });
  const out = await readStageTimings(db, "chg-2");
  assert.deepEqual(out.stages.map((s) => s.stage), ["impact", "investigate", "match", "fix", "proof", "approve"]);
  assert.ok(out.stages.every((s) => typeof s.ms === "number"));
  assert.equal(typeof out.provenInMs, "number");
});

test("outside an incident nothing is recorded and a broken Atlas never throws", async () => {
  assert.equal(await timeStage("fix", async () => 7), 7);
  const broken = { collection: () => ({ updateOne: async () => { throw new Error("atlas down"); } }) } as unknown as Db;
  assert.equal(await timeStage("fix", async () => 8, "chg-3", broken), 8);
});

test("a new incident forgets the last run's timings but keeps the ingest that opened it", async () => {
  const db = fakeDb();
  await markStage(db, "chg-live", "impact", "start", t(0)); // last rehearsal
  await recordIngest(db, "chg-live", { startedAt: t(50), endedAt: t(51) });
  await startIncidentTimings(db, "chg-live", t(55));
  assert.deepEqual((await readStageTimings(db, "chg-live")).stages.map((s) => [s.stage, s.ms]), [["ingest", 1000]]);
  await startIncidentTimings(db, "chg-live", new Date(t(51).getTime() + 10 * 60_000)); // a stale ingest is dropped too
  assert.deepEqual(await readStageTimings(db, "chg-live"), { stages: [] });
});
