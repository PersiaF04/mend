import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { airtableApiKeyRetirement } from "../../src/vendors/records/airtable-api.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

test("airtableApiKeyRetirement carries verified Airtable changelog metadata and dates", () => {
  assert.equal(airtableApiKeyRetirement.id, "airtable-api-key-retirement");
  assert.equal(airtableApiKeyRetirement.vendor, "Airtable");
  assert.match(airtableApiKeyRetirement.announcedAt, ISO_DATE);
  assert.match(airtableApiKeyRetirement.effectiveAt, ISO_DATE);
  assert.equal(airtableApiKeyRetirement.announcedAt, "2023-01-18");
  assert.equal(airtableApiKeyRetirement.effectiveAt, "2024-02-01");
  assert.ok(airtableApiKeyRetirement.announcedAt < airtableApiKeyRetirement.effectiveAt);

  const url = new URL(airtableApiKeyRetirement.changelogUrl);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "airtable.com");
  assert.equal(url.pathname, "/developers/web/api/changelog");
  assert.deepEqual(airtableApiKeyRetirement.platforms, ["n8n", "make", "zapier"]);
});

test("airtableApiKeyRetirement maps legacy api_key auth paths to Bearer tokens", () => {
  const byFrom = new Map(airtableApiKeyRetirement.replacements.map((r) => [r.from, r]));

  const queryParam = byFrom.get("query.api_key");
  assert.equal(queryParam?.to, "headers.Authorization");
  assert.equal(queryParam?.kind, "move");
  assert.match(queryParam?.guard ?? "", /Authorization: Bearer/);

  const authHeader = byFrom.get("headers.Authorization (api_key)");
  assert.equal(authHeader?.to, "headers.Authorization (Bearer pat)");
  assert.equal(authHeader?.kind, "type-change");
  assert.match(authHeader?.guard ?? "", /personal access token/i);

  const webhookAuth = byFrom.get("webhooks.auth.api_key");
  assert.equal(webhookAuth?.to, "webhooks.auth.bearer_token");
  assert.equal(webhookAuth?.kind, "move");
  assert.match(webhookAuth?.guard ?? "", /webhook:manage/);
});

test("importing airtable-api registers the record in the vendor registry", () => {
  assert.equal(changeFor(airtableApiKeyRetirement.id), airtableApiKeyRetirement);
  assert.ok(allChanges().includes(airtableApiKeyRetirement));
});
