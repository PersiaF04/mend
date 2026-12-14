import test from "node:test";
import assert from "node:assert/strict";
import { SILENT_DATA_FAILURES } from "../../src/vendors/silent-data.ts";

test("silent-data failures are complete and sourced", () => {
  assert.equal(SILENT_DATA_FAILURES.length, 7);
  for (const f of SILENT_DATA_FAILURES) {
    assert.match(f.id, /^[a-z0-9-]+$/);
    assert.match(f.source, /^https:\/\//);
    assert.ok(f.description.length > 10);
  }
});
