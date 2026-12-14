import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { slackLegacyChange } from "../../src/vendors/records/slack-legacy.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

test("slackLegacyChange has verified Slack changelog metadata and dates", () => {
  assert.equal(slackLegacyChange.id, "slack-legacy-methods-retirement");
  assert.equal(slackLegacyChange.vendor, "Slack");
  assert.match(slackLegacyChange.announcedAt, ISO_DATE);
  assert.match(slackLegacyChange.effectiveAt, ISO_DATE);
  assert.equal(slackLegacyChange.announcedAt, "2020-01-07");
  assert.equal(slackLegacyChange.effectiveAt, "2021-02-24");
  assert.ok(slackLegacyChange.announcedAt < slackLegacyChange.effectiveAt);

  const url = new URL(slackLegacyChange.changelogUrl);
  assert.equal(url.hostname, "api.slack.com");
  assert.ok(url.pathname.startsWith("/changelog/"));
  assert.deepEqual(slackLegacyChange.platforms, ["n8n", "make", "zapier"]);
});

test("slackLegacyChange maps all four retired namespaces to Conversations API", () => {
  const prefixes = new Set(slackLegacyChange.replacements.map((r) => r.from.split(".")[0]));
  assert.deepEqual(prefixes, new Set(["channels", "groups", "im", "mpim"]));

  for (const r of slackLegacyChange.replacements) {
    assert.ok(r.to?.startsWith("conversations."), `expected conversations.* target for ${r.from}`);
    assert.equal(r.kind, "rename");
  }

  const byFrom = new Map(slackLegacyChange.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.get("channels.list")?.guard, "types=public_channel");
  assert.equal(byFrom.get("groups.list")?.guard, "types=private_channel");
  assert.equal(byFrom.get("mpim.list")?.guard, "types=mpim");
});

test("importing slack-legacy registers the record in the vendor registry", () => {
  assert.equal(changeFor(slackLegacyChange.id), slackLegacyChange);
  assert.ok(allChanges().includes(slackLegacyChange));
});
