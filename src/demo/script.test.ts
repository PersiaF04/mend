import { test } from "node:test";
import assert from "node:assert/strict";
import { play, storyline, stubLanes, type DemoLanes } from "./script.ts";

const keys = (...ks: string[]) => {
  const printed: string[] = [];
  return { printed, io: { waitKey: async () => ks.shift() ?? " ", print: (s: string) => void printed.push(s) } };
};

test("the storyline runs the seven beats in stage order", async () => {
  const beats = storyline(stubLanes);
  assert.deepEqual(beats.map((b) => b.key), ["ship", "flag", "match", "naive", "structural", "approve", "second"]);
  const { io, printed } = keys();
  const out = await play(beats, io);
  assert.equal(out.length, 7);
  assert.ok(out.every((r) => !r.live), "stubs are replays");
  assert.match(printed.join("\n"), /41\/50 passed[\s\S]*50\/50 passed/);
});

test("a live lane is marked live; a failing lane doesn't stop the show", async () => {
  const lanes: DemoLanes = {
    ...stubLanes,
    flag: async () => ({ line: "7 flagged", live: true }),
    match: async () => {
      throw new Error("Atlas unreachable");
    },
  };
  const { io, printed } = keys();
  const out = await play(storyline(lanes), io);
  assert.equal(out[1]?.live, true);
  assert.match(out[2]?.line ?? "", /failed: Atlas unreachable/);
  assert.equal(out.length, 7);
  assert.match(printed.join("\n"), /LIVE {2}7 flagged/);
});

test("q stops after the current beat", async () => {
  const { io } = keys(" ", " ", "q");
  assert.equal((await play(storyline(stubLanes), io)).length, 2);
});
