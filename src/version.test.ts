import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSha, readVersion, versionInfo, versionLine } from "./version.ts";

test("VERSION is semver and package.json matches it", () => {
  const version = readVersion();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.version, version, "bump package.json \"version\" to match VERSION");
});

test("an injected SHA wins and is shortened to 7 chars", () => {
  assert.equal(readSha({ MEND_GIT_SHA: "abc1234def" }), "abc1234");
  assert.equal(readSha({ GITHUB_SHA: "0123456789abcdef" }), "0123456");
});

test("the banner reads mend <version> (<sha>)", () => {
  assert.equal(versionLine({ version: "0.1.0", sha: "abc1234" }), "mend 0.1.0 (abc1234)");
  assert.match(versionLine(), /^mend \d+\.\d+\.\d+ \(\w+\)$/);
  assert.equal(versionInfo().version, readVersion());
});
