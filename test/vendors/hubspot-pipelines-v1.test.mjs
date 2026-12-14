import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { hubspotPipelinesV1 } from "../../src/vendors/records/hubspot-pipelines-v1.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);

test("hubspot-pipelines-v1 registers itself on import", () => {
  assert.equal(changeFor("hubspot-pipelines-v1"), hubspotPipelinesV1);
  assert.ok(allChanges().includes(hubspotPipelinesV1));
});

test("hubspot-pipelines-v1 carries verified HubSpot changelog metadata and dates", () => {
  assert.equal(hubspotPipelinesV1.id, "hubspot-pipelines-v1");
  assert.equal(hubspotPipelinesV1.vendor, "hubspot");
  assert.match(hubspotPipelinesV1.announcedAt, ISO_DATE);
  assert.match(hubspotPipelinesV1.effectiveAt, ISO_DATE);
  assert.equal(hubspotPipelinesV1.announcedAt, "2026-08-14");
  assert.equal(hubspotPipelinesV1.effectiveAt, "2026-12-04");
  assert.ok(hubspotPipelinesV1.announcedAt < hubspotPipelinesV1.effectiveAt);
  assert.equal(
    hubspotPipelinesV1.changelogUrl,
    "https://developers.hubspot.com/changelog/pipelines-api-v1-sunset",
  );
  assert.deepEqual(hubspotPipelinesV1.platforms, ["n8n", "make", "zapier"]);
});

test("hubspot-pipelines-v1 maps v1 endpoint and response fields to v3", () => {
  const byFrom = new Map(hubspotPipelinesV1.replacements.map((r) => [r.from, r]));

  for (const r of hubspotPipelinesV1.replacements) {
    assert.ok(VALID_KINDS.has(r.kind), `unexpected kind: ${r.kind}`);
  }

  assert.deepEqual(byFrom.get("/crm-pipelines/v1/pipelines/{objectType}"), {
    from: "/crm-pipelines/v1/pipelines/{objectType}",
    to: "/crm/v3/pipelines/{objectType}",
    kind: "move",
  });
  assert.equal(byFrom.get("pipeline.pipelineId")?.to, "pipeline.id");
  assert.equal(byFrom.get("stage.stageId")?.to, "stage.id");

  const active = byFrom.get("pipeline.active");
  assert.equal(active?.to, "pipeline.archived");
  assert.equal(active?.guard, "pipeline.archived === false");

  assert.equal(byFrom.get("pipeline.createdAt")?.kind, "type-change");
  assert.equal(byFrom.get("pipeline.updatedAt")?.kind, "type-change");
});
