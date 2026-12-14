import { test } from "node:test";
import assert from "node:assert/strict";
import { mongoClientOptions, timeoutMs, TIMEOUT_DEFAULTS } from "./timeouts.ts";

test("defaults apply unless env sets a positive number", () => {
  assert.equal(timeoutMs("VOYAGE_TIMEOUT_MS", {}), 15_000);
  assert.equal(timeoutMs("N8N_TIMEOUT_MS", { N8N_TIMEOUT_MS: "2500" }), 2500);
  assert.equal(timeoutMs("CLAUDE_TIMEOUT_MS", { CLAUDE_TIMEOUT_MS: "nope" }), TIMEOUT_DEFAULTS.CLAUDE_TIMEOUT_MS);
  assert.equal(timeoutMs("MONGO_TIMEOUT_MS", { MONGO_TIMEOUT_MS: "0" }), 5_000);
});

test("Mongo clients fail server selection in seconds, not 30 s", () => {
  assert.deepEqual(mongoClientOptions({ MONGO_TIMEOUT_MS: "1234" }), { serverSelectionTimeoutMS: 1234, connectTimeoutMS: 1234, appName: "mend", monitorCommands: true });
  assert.equal(mongoClientOptions({}).serverSelectionTimeoutMS, 5_000);
});
