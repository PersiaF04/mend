import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/**
 * HubSpot CRM Associations API v3 replacing the legacy v1 endpoints
 * (`/crm-associations/v1/associations*`).
 *
 * CRM API v3 entered developer preview on 2020-01-22 and reached general
 * availability on 2020-03-31 (confirmed in HubSpot's v3 GA post; the original
 * 2020 changelog slug now returns 404). The live canonical migration reference
 * is HubSpot's Associations migration guide.
 */
const replacements: FieldReplacement[] = [
  {
    from: "PUT /crm-associations/v1/associations",
    to: "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/create",
    kind: "move",
    guard: "pass { inputs: [{ from: { id }, to: { id }, type }] } as POST body",
  },
  {
    from: "PUT /crm-associations/v1/associations/delete",
    to: "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/archive",
    kind: "move",
    guard: "pass { inputs: [{ from: { id }, to: { id }, type }] } as POST body",
  },
  {
    from: "GET /crm-associations/v1/associations/{fromObjectId}/{category}/{definitionId}",
    to: "POST /crm/v3/associations/{fromObjectType}/{toObjectType}/batch/read",
    kind: "move",
    guard: "pass { inputs: [{ id }] } as POST body",
  },
  {
    from: "fromObjectId",
    to: "inputs[].from.id",
    kind: "move",
    guard: "typeof id === 'string'",
  },
  {
    from: "toObjectId",
    to: "inputs[].to.id",
    kind: "move",
    guard: "typeof id === 'string'",
  },
  {
    from: "definitionId",
    to: "inputs[].type",
    kind: "rename",
    guard: "use v3 association type name or numeric id from /types",
  },
];

export const hubspotV3Associations: VendorChangeRecord = {
  id: "hubspot-v3-associations",
  vendor: "HubSpot",
  title: "HubSpot CRM v3 Associations API replaces v1 association endpoints",
  announcedAt: "2020-01-22",
  effectiveAt: "2020-03-31",
  changelogUrl: "https://developers.hubspot.com/docs/api-reference/legacy/crm/associations/migration-guide",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(hubspotV3Associations);
