import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const yaml = parse(read("../../../docs/slack/manifest.yaml"));
const json = JSON.parse(read("./manifest.json"));

test("docs/slack/manifest.yaml is a bot-only app with interactivity at /api/slack/interactions", () => {
  assert.equal(yaml.display_information.name, "Mend");
  assert.ok(yaml.display_information.description.length <= 140, "Slack caps the short description at 140 chars");
  assert.equal(yaml.settings.interactivity.is_enabled, true);
  assert.equal(new URL(yaml.settings.interactivity.request_url).pathname, "/api/slack/interactions");
  assert.deepEqual(yaml.oauth_config.scopes.bot, ["chat:write", "chat:write.public"]);
  assert.equal(yaml.oauth_config.scopes.user, undefined, "no user scopes");
});

test("the YAML and JSON manifests agree on name, scopes and the interactivity URL", () => {
  assert.equal(json.display_information.name, yaml.display_information.name);
  assert.deepEqual(json.oauth_config.scopes.bot, yaml.oauth_config.scopes.bot);
  assert.equal(json.settings.interactivity.request_url, yaml.settings.interactivity.request_url);
});

test("the README names both secrets and the interactivity path", () => {
  const readme = read("../../../docs/slack/README.md");
  for (const s of ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET", "/api/slack/interactions", "manifest.yaml"]) assert.ok(readme.includes(s), s);
});
