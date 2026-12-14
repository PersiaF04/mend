import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { parseAutocuaOutput } from "../../src/investigate/autocua.ts";
import { slackLegacyChange } from "../../src/vendors/records/slack-legacy.ts";
import { slackFilesUploadDeprecation } from "../../src/vendors/records/slack-deprecated-methods.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIXTURE_URL = new URL("./fixtures/slack-deprecated-methods.json", import.meta.url);

test("slackFilesUploadDeprecation has verified Slack changelog metadata distinct from slack-legacy", () => {
  assert.equal(slackFilesUploadDeprecation.id, "slack-files-upload-deprecation");
  assert.notEqual(slackFilesUploadDeprecation.id, slackLegacyChange.id);
  assert.notEqual(slackFilesUploadDeprecation.changelogUrl, slackLegacyChange.changelogUrl);
  assert.equal(slackFilesUploadDeprecation.vendor, "Slack");
  assert.match(slackFilesUploadDeprecation.announcedAt, ISO_DATE);
  assert.match(slackFilesUploadDeprecation.effectiveAt, ISO_DATE);
  assert.equal(slackFilesUploadDeprecation.announcedAt, "2024-04-09");
  assert.equal(slackFilesUploadDeprecation.effectiveAt, "2025-11-12");
  assert.ok(slackFilesUploadDeprecation.announcedAt < slackFilesUploadDeprecation.effectiveAt);

  const url = new URL(slackFilesUploadDeprecation.changelogUrl);
  assert.equal(url.hostname, "api.slack.com");
  assert.equal(url.pathname, "/changelog/2024-04-a-better-way-to-upload-files-is-here-to-stay");
  assert.deepEqual(slackFilesUploadDeprecation.platforms, ["n8n", "make", "zapier"]);
});

test("slackFilesUploadDeprecation maps files.upload to sequenced external upload methods", () => {
  const targets = slackFilesUploadDeprecation.replacements.map((r) => r.to);
  assert.deepEqual(targets, ["files.getUploadURLExternal", "files.completeUploadExternal"]);

  for (const r of slackFilesUploadDeprecation.replacements) {
    assert.equal(r.kind, "move");
    assert.ok(r.guard && r.guard.length > 0, `expected guard for ${r.from}`);
  }
});

test("importing slack-deprecated-methods registers the record in the vendor registry", () => {
  assert.equal(changeFor(slackFilesUploadDeprecation.id), slackFilesUploadDeprecation);
  assert.ok(allChanges().includes(slackFilesUploadDeprecation));
});

test("recorded autocua fixture parses into an Investigation matching the vendor record", () => {
  const raw = readFileSync(FIXTURE_URL, "utf8");
  const investigation = parseAutocuaOutput(raw);
  assert.equal(investigation.sourceUrl, slackFilesUploadDeprecation.changelogUrl);
  assert.match(investigation.answer, /files\.getUploadURLExternal/);
  assert.match(investigation.answer, /files\.completeUploadExternal/);
  assert.match(investigation.quote, /files\.upload/);
});
