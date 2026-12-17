import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Without this, every push to a PR queued a full set of runs behind the stale ones,
// and the shared queue reached 1,000+ runs the night before the demo.
test("every pull_request workflow cancels a PR's superseded runs", () => {
  const dir = new URL("../.github/workflows/", import.meta.url);
  const missing = readdirSync(dir)
    .filter((f) => f.endsWith(".yml"))
    .filter((f) => {
      const y = readFileSync(new URL(f, dir), "utf8");
      // `true` cancels on main too (a merge wave only needs its newest commit tested).
      const cancels = /cancel-in-progress: (true|\$\{\{ github\.event_name == 'pull_request' \}\})$/m.test(y);
      return /^\s+pull_request:/m.test(y) && !cancels;
    });
  assert.deepEqual(missing, []);
});
