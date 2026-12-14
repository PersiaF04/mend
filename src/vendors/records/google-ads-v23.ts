import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** Google Ads API v23 sunsets in Feb 2027 (vendor names the month only). */
export const googleAdsV23Record: VendorChangeRecord = {
  id: "google-ads-v23-sunset",
  vendor: "Google",
  title: "Google Ads API v23 sunset (Feb 2027)",
  announcedAt: "2026-12-14",
  effectiveAt: "2027-02-01",
  changelogUrl: "https://developers.google.com/google-ads/api/docs/migration/summaries",
  replacements: [
    {
      from: "googleads:v23",
      to: "googleads:v24",
      kind: "type-change",
      guard: "Upgrade the client library and request version together",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(googleAdsV23Record);
