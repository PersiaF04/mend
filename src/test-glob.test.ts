import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// #164: the investigate and vendor tests live in test/ and must run in CI with the rest.
test("npm test runs test/investigate and test/vendors", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: { test: string } };
  assert.match(pkg.scripts.test, /"src\/\*\*\/\*\.test\.ts"/);
  assert.match(pkg.scripts.test, /"test\/\{investigate,vendors\}\/\*\.test\.mjs"/);
});
