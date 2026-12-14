import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeVoyage } from "../adapters/fakes.ts";
import { connect } from "../core/db.ts";
import { checklist, parseStageArgs, prepareAtlas, stageLanes } from "./stage.ts";

test("flags switch offline and Atlas", () => {
  assert.deepEqual(parseStageArgs([]), { offline: false, atlas: true });
  assert.deepEqual(parseStageArgs(["--offline", "--no-atlas"]), { offline: true, atlas: false });
});

test("the checklist says what is live and what is replayed", () => {
  const live = checklist({ offline: false, atlas: true }, { atlas: "ok", seeded: 60, warmMs: 12 });
  assert.match(live[0]!, /^LIVE +Atlas: reset, seeded 60 docs, warm in 12 ms/);
  assert.match(live[1]!, /^LIVE +Replay proof/);
  const off = checklist({ offline: true, atlas: false }, { atlas: "skipped" });
  assert.match(off[0]!, /^REPLAY +Atlas: skipped \(--no-atlas\)/);
  assert.ok(off.filter((l) => l.includes("(--offline)")).length === 3);
  assert.match(checklist({ offline: false, atlas: true }, { atlas: "querySrv ENOTFOUND" })[0]!, /unreachable: querySrv/);
});

test("the proof beats are live, the rest replay", async () => {
  const lanes = stageLanes();
  assert.equal((await lanes.proveNaive()).live, true);
  assert.equal((await lanes.flag()).live, false);
});

const uri = process.env.MONGODB_TEST_URI;
test("npm run demo resets only the demo workspace, to the same world as demo:reset", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 120_000 }, async () => {
  const { client, db } = await connect(uri, `mend_stage_${Date.now()}`);
  try {
    await db.collection("approvals").insertOne({ _id: "ap-other", workspaceId: "ws-other" } as never);
    const s = await prepareAtlas(db, new FakeVoyage());
    assert.deepEqual([s.atlas, s.seeded], ["ok", 23 + 350 + 2]);
    assert.ok(await db.collection("vendor_changes").findOne({ _id: "change-stripe-basil" } as never));
    assert.ok(await db.collection("approvals").findOne({ _id: "ap-other" } as never), "another workspace survives");
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
