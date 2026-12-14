import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import {
  hubspot2027Records,
  hubspotLegacyApisEos,
  hubspotOauthV1Sunset,
} from "../../src/vendors/records/hubspot-2027.ts";

test("registers HubSpot 2027 deprecation records on import", () => {
  for (const record of hubspot2027Records) {
    assert.equal(changeFor(record.id), record);
    assert.ok(allChanges().includes(record));
  }
});

test("HubSpot 2027 records have valid metadata and 2027 effective dates", () => {
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  for (const record of hubspot2027Records) {
    assert.equal(record.vendor, "HubSpot");
    assert.match(record.announcedAt, isoDate);
    assert.match(record.effectiveAt, /^2027-\d{2}-\d{2}$/);
    assert.ok(record.announcedAt < record.effectiveAt);
    assert.equal(new URL(record.changelogUrl).hostname, "developers.hubspot.com");
    assert.ok(record.replacements.length > 0);
    assert.deepEqual(record.platforms, ["n8n", "make", "zapier"]);
  }
});

test("v1 OAuth sunset maps deprecated endpoints to /oauth/2026-03/", () => {
  assert.equal(hubspotOauthV1Sunset.effectiveAt, "2027-02-16");
  const byFrom = new Map(hubspotOauthV1Sunset.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.get("POST /v1/token")?.to, "POST /oauth/2026-03/token");
  assert.equal(
    byFrom.get("GET /v1/access-tokens/{token}")?.to,
    "POST /oauth/2026-03/token/introspect",
  );
  assert.equal(
    byFrom.get("DELETE /v1/refresh-tokens/{token}")?.to,
    "POST /oauth/2026-03/token/revoke",
  );
  assert.ok(byFrom.get("DELETE /v1/refresh-tokens/{token}")?.guard);
});

test("legacy v1-v3 end of support records exact DBV moves and unmapped legacy prefixes", () => {
  assert.equal(hubspotLegacyApisEos.effectiveAt, "2027-09-15");
  const byFrom = new Map(hubspotLegacyApisEos.replacements.map((r) => [r.from, r]));
  assert.equal(
    byFrom.get("/crm/v3/objects/{objectType}")?.to,
    "/crm/objects/2026-09/{objectType}",
  );
  assert.equal(
    byFrom.get("/crm/v3/pipelines/{objectType}")?.to,
    "/crm/2026-09/pipelines/{objectType}",
  );
  assert.equal(byFrom.get("/v1/")?.to, null);
  assert.equal(byFrom.get("/v1/")?.kind, "remove");
  assert.equal(byFrom.get("/v2/")?.to, null);
  assert.equal(byFrom.get("/v2/")?.kind, "remove");
});
