import { test } from "node:test";
import assert from "node:assert/strict";
import { CreateWorkspaceRequestSchema, CreateWorkspaceResponseSchema, RemoveSampleResponseSchema } from "./types.ts";

test("sample-data contract (#855): the request flag and both reply shapes", () => {
  assert.deepEqual(CreateWorkspaceRequestSchema.parse({ name: " Brightside ", sample: true }), { name: "Brightside", sample: true });
  assert.equal(CreateWorkspaceRequestSchema.safeParse({ name: "x", sample: "yes" }).success, false);
  const ws = { _id: "ws_1", name: "Brightside", slug: "brightside", createdAt: new Date() };
  assert.equal(CreateWorkspaceResponseSchema.parse(ws).sample, undefined, "no sample counts unless asked for");
  assert.deepEqual(CreateWorkspaceResponseSchema.parse({ ...ws, sample: { clients: 2, workflows: 6, runs: 84 } }).sample, { clients: 2, workflows: 6, runs: 84 });
  assert.equal(RemoveSampleResponseSchema.safeParse({ removed: { clients: -1, workflows: 0, runs: 0 } }).success, false);
});
