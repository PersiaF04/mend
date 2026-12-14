import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FixSchema, RunSchema, VendorChangeSchema } from "./types.ts";
import { DEMO_WORKFLOW_ID, NEW_PATH, OLD_PATH } from "./fixtures.ts";
import { generateFixtures } from "./fixtures-runs.ts";

const f = generateFixtures();

test("fixtures on disk match the seeded generator (run npm run fixtures)", () => {
  for (const [name, data] of Object.entries(f)) {
    const disk = readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), "utf8");
    assert.equal(disk, JSON.stringify(data, null, 2) + "\n", name);
  }
});

test("runs, the change and the fixes parse, with unique run ids", () => {
  f.runs.forEach((r) => RunSchema.parse(r));
  f.fixes.forEach((x) => FixSchema.parse(x));
  f.vendorChanges.forEach((c) => VendorChangeSchema.parse(c));
  assert.equal(new Set(f.runs.map((r) => r._id)).size, f.runs.length);
});

test("each affected workflow has 50 pre-Basil runs, about 9 of them one-offs", () => {
  const hit = f.workflows.filter((w) => w.fieldPaths.includes(OLD_PATH));
  let total = 0;
  for (const w of hit) {
    const runs = f.runs.filter((r) => r.workflowId === w._id);
    assert.equal(runs.length, 50);
    assert.ok(runs.every((r) => r.status === "success" && r.vendorApiVersion === "2025-02-24.acacia"));
    const oneOffs = runs.filter((r) => (r.steps[1]!.output as { subscriptionId: unknown }).subscriptionId === null).length;
    assert.ok(oneOffs >= 4 && oneOffs <= 15, `${w._id} has ${oneOffs} one-offs`);
    total += oneOffs;
  }
  assert.ok(Math.abs(total / hit.length - 9) <= 2, `mean ${total / hit.length}`);
  const demo = f.runs.find((r) => r.workflowId === DEMO_WORKFLOW_ID)!;
  assert.equal(demo.steps[1]!.node, "Map invoice to deal");
  assert.ok((demo.steps[0]!.output as { body: unknown }).body, "n8n webhook runs carry body");
});

test("2 approved structural fixes on Kite SaaS workflows already on the new path", () => {
  assert.equal(f.fixes.length, 2);
  for (const fix of f.fixes) {
    const w = f.workflows.find((x) => x._id === fix.workflowId)!;
    assert.equal(w.client, "Kite SaaS");
    assert.ok(w.fieldPaths.includes(NEW_PATH) && fix.approvedBy && fix.kind === "structural");
    assert.match(fix.searchText, /invoice\.subscription/);
    assert.equal(w.nodes.some((n) => n.name === fix.patches[0]!.node), true);
  }
});
