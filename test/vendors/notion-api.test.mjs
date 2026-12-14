import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { notionApi20250903 } from "../../src/vendors/records/notion-api.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);

test("registers notion-api-2025-09-03-data-sources in the vendor registry on import", () => {
  const registered = changeFor("notion-api-2025-09-03-data-sources");
  assert.equal(registered, notionApi20250903);
  assert.ok(allChanges().includes(notionApi20250903));
});

test("records verified Notion API 2025-09-03 dates and canonical upgrade guide URL", () => {
  assert.equal(notionApi20250903.vendor, "Notion");
  assert.equal(notionApi20250903.announcedAt, "2025-08-26");
  assert.equal(notionApi20250903.effectiveAt, "2025-09-03");
  assert.match(notionApi20250903.announcedAt, ISO_DATE);
  assert.match(notionApi20250903.effectiveAt, ISO_DATE);
  assert.ok(notionApi20250903.announcedAt < notionApi20250903.effectiveAt);

  const url = new URL(notionApi20250903.changelogUrl);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "developers.notion.com");
  assert.equal(url.pathname, "/guides/get-started/upgrade-guide-2025-09-03");
});

test("maps database endpoints and fields to data_sources equivalents", () => {
  const byFrom = new Map(notionApi20250903.replacements.map((r) => [r.from, r]));

  assert.equal(
    byFrom.get("POST /v1/databases/:database_id/query")?.to,
    "POST /v1/data_sources/:data_source_id/query",
  );
  assert.equal(
    byFrom.get("GET /v1/databases/:database_id")?.to,
    "GET /v1/data_sources/:data_source_id",
  );
  assert.equal(
    byFrom.get("PATCH /v1/databases/:database_id")?.to,
    "PATCH /v1/data_sources/:data_source_id",
  );
  assert.equal(byFrom.get("parent.database_id")?.to, "parent.data_source_id");
  assert.equal(byFrom.get("parent.database_id")?.kind, "rename");
  assert.equal(byFrom.get("relation.database_id")?.to, "relation.data_source_id");
  assert.equal(byFrom.get("database.properties")?.to, "data_source.properties");

  for (const replacement of notionApi20250903.replacements) {
    assert.ok(replacement.from.length > 0);
    assert.ok(VALID_KINDS.has(replacement.kind));
    assert.ok(replacement.guard && replacement.guard.length > 0);
  }
});

test("covers all three automation platforms", () => {
  assert.deepEqual(notionApi20250903.platforms, ["n8n", "make", "zapier"]);
});
