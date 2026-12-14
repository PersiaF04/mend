import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/**
 * Airtable started deprecating legacy user API keys on 2023-01-18 and ended
 * support on 2024-02-01. Requests must authenticate via `Authorization: Bearer`
 * using a scoped personal access token or OAuth access token; passing tokens in
 * the legacy `api_key` URL query parameter is unsupported.
 */
export const airtableApiKeyRetirement: VendorChangeRecord = {
  id: "airtable-api-key-retirement",
  vendor: "Airtable",
  title: "Airtable retires legacy user API keys in favor of personal access tokens and OAuth",
  announcedAt: "2023-01-18",
  effectiveAt: "2024-02-01",
  changelogUrl: "https://airtable.com/developers/web/api/changelog",
  replacements: [
    {
      from: "query.api_key",
      to: "headers.Authorization",
      kind: "move",
      guard: "Send 'Authorization: Bearer <token>' with a personal access token or OAuth token; api_key query param is unsupported",
    },
    {
      from: "headers.Authorization (api_key)",
      to: "headers.Authorization (Bearer pat)",
      kind: "type-change",
      guard: "Replace legacy user API keys with a personal access token or OAuth token scoped to the target base and permissions",
    },
    {
      from: "webhooks.auth.api_key",
      to: "webhooks.auth.bearer_token",
      kind: "move",
      guard: "Authenticate webhook calls with a personal access token or OAuth token carrying the webhook:manage scope",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(airtableApiKeyRetirement);
