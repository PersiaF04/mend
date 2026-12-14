import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** HubSpot v1 OAuth API sunset taking effect 16 Feb 2027. */
export const hubspotOauthV1Sunset: VendorChangeRecord = {
  id: "hubspot-2027-oauth-v1-sunset",
  vendor: "HubSpot",
  title: "HubSpot v1 OAuth API sunset (migrate to /oauth/2026-03/)",
  announcedAt: "2026-05-12",
  effectiveAt: "2027-02-16",
  changelogUrl: "https://developers.hubspot.com/changelog/v1-oauth-api-deprecation",
  replacements: [
    {
      from: "POST /v1/token",
      to: "POST /oauth/2026-03/token",
      kind: "move",
    },
    {
      from: "GET /v1/access-tokens/{token}",
      to: "POST /oauth/2026-03/token/introspect",
      kind: "move",
      guard: "pass token in POST body instead of URL path",
    },
    {
      from: "GET /v1/refresh-tokens/{token}",
      to: "POST /oauth/2026-03/token/introspect",
      kind: "move",
      guard: "pass token in POST body instead of URL path",
    },
    {
      from: "DELETE /v1/refresh-tokens/{token}",
      to: "POST /oauth/2026-03/token/revoke",
      kind: "move",
      guard: "pass token in POST body instead of URL path",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

/** HubSpot legacy v1–v3 APIs and legacy apps end of support in Sep 2027. */
export const hubspotLegacyApisEos: VendorChangeRecord = {
  id: "hubspot-2027-legacy-apis-eos",
  vendor: "HubSpot",
  title: "HubSpot legacy v1–v3 APIs end of support (migrate to date-based versioning)",
  announcedAt: "2026-09-15",
  effectiveAt: "2027-09-15",
  changelogUrl:
    "https://developers.hubspot.com/changelog/legacy-apis-and-legacy-apps-whats-going-unsupported-and-when",
  replacements: [
    {
      from: "/crm/v3/objects/{objectType}",
      to: "/crm/objects/2026-09/{objectType}",
      kind: "move",
      guard: "version segment moves after /objects/; verify request and response shapes in 2026-09",
    },
    {
      from: "/crm/v3/pipelines/{objectType}",
      to: "/crm/2026-09/pipelines/{objectType}",
      kind: "move",
      guard: "verify response shape changes in 2026-09",
    },
    {
      from: "/v1/",
      to: null,
      kind: "remove",
      guard: "version segment position shifts per API; map each /v1/ endpoint to its exact 2026-09 DBV path",
    },
    {
      from: "/v2/",
      to: null,
      kind: "remove",
      guard: "version segment position shifts per API; map each /v2/ endpoint to its exact 2026-09 DBV path",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

export const hubspot2027Records: readonly VendorChangeRecord[] = [
  hubspotOauthV1Sunset,
  hubspotLegacyApisEos,
];

for (const record of hubspot2027Records) {
  registerChange(record);
}
