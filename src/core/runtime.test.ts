import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_NODE_MAJOR, nodeMajor } from "./runtime.ts";

test("runs on a supported Node", () => {
  assert.ok(nodeMajor() >= MIN_NODE_MAJOR);
  assert.equal(nodeMajor("22.18.0"), 22);
});
