import { test } from "node:test";
import assert from "node:assert/strict";
import { checklist, parseStageArgs, stageLanes } from "./stage.ts";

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
