import test from "node:test";
import assert from "node:assert/strict";
import { registerChange, changeFor, allChanges } from "../../src/vendors/registry.ts";

const sample = {
  id: "test-change",
  vendor: "TestCo",
  title: "Test change",
  announcedAt: "2026-01-01",
  effectiveAt: "2026-06-01",
  changelogUrl: "https://example.com/changelog",
  replacements: [{ from: "a.b", to: "a.c", kind: "move" }],
  platforms: ["n8n"],
};

test("register and look up a vendor change", () => {
  registerChange(sample);
  assert.equal(changeFor("test-change"), sample);
  assert.ok(allChanges().includes(sample));
});
