import { test } from "node:test";
import assert from "node:assert/strict";
import { stale } from "./index.ts";

test("generated diagrams match architecture.yaml", () => {
  assert.deepEqual(stale(), [], "run `npm run diagrams` and commit the result");
});
