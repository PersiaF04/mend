import { test } from "node:test";
import assert from "node:assert/strict";
import { WorkflowSchema } from "./types.ts";
import { DEMO_N8N_ID, DEMO_WORKFLOW_ID, NEW_PATH, OLD_PATH, workflows } from "./fixtures.ts";

const wfs = workflows();

test("23 workflows that parse, with unique ids", () => {
  wfs.forEach((w) => WorkflowSchema.parse(w));
  assert.equal(new Set(wfs.map((w) => w._id)).size, 23);
  assert.deepEqual(workflows(), wfs, "deterministic");
});

test("the Basil blast radius covers 3 clients on 3 platforms", () => {
  const hit = wfs.filter((w) => w.fieldPaths.includes(OLD_PATH));
  assert.equal(hit.length, 7);
  assert.equal(new Set(hit.map((w) => w.client)).size, 3);
  assert.equal(new Set(hit.map((w) => w.platform)).size, 3);
  const moved = wfs.filter((w) => w.fieldPaths.includes(NEW_PATH));
  assert.deepEqual(moved.map((w) => w.client), ["Kite SaaS", "Kite SaaS"]);
});

test("the live demo workflow keeps the n8n shape from the brief", () => {
  const demo = wfs.find((w) => w._id === DEMO_WORKFLOW_ID)!;
  assert.equal(demo.externalId, DEMO_N8N_ID);
  assert.match(JSON.stringify(demo.definition), /body\.data\.object\.subscription/);
});
