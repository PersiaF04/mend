import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/**
 * HubSpot CRM Pipelines API v1 sunset and migration to CRM Pipelines API v3
 * (and date-versioned 2026-03+ / 2026-09 endpoints, which share the v3 shape).
 *
 * Verified against HubSpot Developer Changelog:
 * https://developers.hubspot.com/changelog/pipelines-api-v1-sunset
 * Announced 2026-08-14; v1 endpoints stop responding after 2026-12-04.
 */
const replacements: FieldReplacement[] = [
  {
    from: "/crm-pipelines/v1/pipelines/{objectType}",
    to: "/crm/v3/pipelines/{objectType}",
    kind: "move",
  },
  {
    from: "pipeline.pipelineId",
    to: "pipeline.id",
    kind: "rename",
  },
  {
    from: "stage.stageId",
    to: "stage.id",
    kind: "rename",
  },
  {
    from: "pipeline.active",
    to: "pipeline.archived",
    kind: "rename",
    guard: "pipeline.archived === false",
  },
  {
    from: "pipeline.createdAt",
    to: "pipeline.createdAt",
    kind: "type-change",
    guard: "typeof pipeline.createdAt === 'string'",
  },
  {
    from: "pipeline.updatedAt",
    to: "pipeline.updatedAt",
    kind: "type-change",
    guard: "typeof pipeline.updatedAt === 'string'",
  },
];

export const hubspotPipelinesV1: VendorChangeRecord = {
  id: "hubspot-pipelines-v1",
  vendor: "hubspot",
  title: "HubSpot CRM Pipelines API v1 sunset (migrate to v3)",
  announcedAt: "2026-08-14",
  effectiveAt: "2026-12-04",
  changelogUrl: "https://developers.hubspot.com/changelog/pipelines-api-v1-sunset",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(hubspotPipelinesV1);
