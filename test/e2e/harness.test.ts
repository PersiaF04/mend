import { test } from "node:test";
import assert from "node:assert/strict";
import { missingLane, renderStatus } from "./harness.ts";

test("missingLane names the first lane whose folder is absent", () => {
  const exists = (p: string) => p === "src/server";
  const lanes = [{ lane: 8, path: "src/server" }, { lane: 4, path: "src/proof" }];
  assert.equal(missingLane(lanes, exists), "pending: lane 4 (src/proof not on main yet)");
  assert.equal(missingLane(lanes.slice(0, 1), exists), undefined);
});

test("renderStatus counts passes and ticks only passing steps", () => {
  const md = renderStatus(
    [
      { title: "Ship Basil", status: "pass" },
      { title: "Naive fix", status: "pending", note: "pending: lane 4" },
      { title: "Approve", status: "fail", note: "boom" },
    ],
    new Date("2026-12-15T09:00:00Z"),
  );
  assert.match(md, /\*\*1\/3 steps pass\.\*\*/);
  assert.match(md, /- \[x\] Ship Basil\n/);
  assert.match(md, /- \[ \] Naive fix · pending: lane 4\n/);
  assert.match(md, /- \[ \] FAIL Approve · boom\n/);
  assert.match(md, /2026-12-15T09:00:00\.000Z/);
});
