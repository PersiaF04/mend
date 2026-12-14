import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { hubspotV3Associations } from "../../src/vendors/records/hubspot-v3-associations.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);
const FIXTURE_URL = new URL("./fixtures/hubspot-v3-associations.json", import.meta.url);

test("hubspot-v3-associations registers itself on import", () => {
  assert.equal(changeFor("hubspot-v3-associations"), hubspotV3Associations);
  assert.ok(allChanges().includes(hubspotV3Associations));
});

test("hubspot-v3-associations carries verified HubSpot metadata and dates", () => {
  assert.equal(hubspotV3Associations.id, "hubspot-v3-associations");
  assert.equal(hubspotV3Associations.vendor, "HubSpot");
  assert.match(hubspotV3Associations.announcedAt, ISO_DATE);
  assert.match(hubspotV3Associations.effectiveAt, ISO_DATE);
  assert.equal(hubspotV3Associations.announcedAt, "2020-01-22");
  assert.equal(hubspotV3Associations.effectiveAt, "2020-03-31");
  assert.ok(hubspotV3Associations.announcedAt < hubspotV3Associations.effectiveAt);
  assert.equal(
    hubspotV3Associations.changelogUrl,
    "https://developers.hubspot.com/docs/api-reference/legacy/crm/associations/migration-guide",
  );
  assert.deepEqual(hubspotV3Associations.platforms, ["n8n", "make", "zapier"]);
});

test("hubspot-v3-associations maps v1 endpoints and payload fields to v3", () => {
  const byFrom = new Map(hubspotV3Associations.replacements.map((r) => [r.from, r]));

  for (const r of hubspotV3Associations.replacements) {
    assert.ok(VALID_KINDS.has(r.kind), `unexpected kind: ${r.kind}`);
  }

  assert.equal(
    byFrom.get("PUT /crm-associations/v1/associations")?.to,
    "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/create",
  );
  assert.equal(
    byFrom.get("PUT /crm-associations/v1/associations/delete")?.to,
    "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/archive",
  );
  assert.equal(
    byFrom.get("GET /crm-associations/v1/associations/{fromObjectId}/{category}/{definitionId}")?.to,
    "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/read",
  );
  assert.equal(byFrom.get("fromObjectId")?.to, "inputs[].from.id");
  assert.equal(byFrom.get("toObjectId")?.to, "inputs[].to.id");
  assert.equal(byFrom.get("definitionId")?.to, "inputs[].type");
});

test("hubspot-v3-associations recorded fixture matches AutoCua contract", () => {
  const raw = JSON.parse(readFileSync(FIXTURE_URL, "utf8"));
  const parsed = AutocuaRawResultSchema.parse(raw);

  assert.equal(parsed.ok, true);
  assert.ok(parsed.answer?.includes("/crm/v3/associations/"));
  assert.ok(parsed.url_visited.includes(hubspotV3Associations.changelogUrl));
});
