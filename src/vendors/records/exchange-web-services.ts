import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** Exchange Web Services shuts down 1 Apr 2027; Microsoft Graph is the replacement. */
export const exchangeWebServicesRecord: VendorChangeRecord = {
  id: "exchange-web-services-shutdown",
  vendor: "Microsoft",
  title: "Exchange Web Services shutdown, migrate to Microsoft Graph",
  announcedAt: "2026-12-14",
  effectiveAt: "2027-04-01",
  changelogUrl: "https://learn.microsoft.com/en-us/exchange/client-developer/exchange-web-services/ews-api-versions",
  replacements: [
    {
      from: "ews",
      to: "graph.microsoft.com",
      kind: "remove",
      guard: "Rewrite EWS calls as Microsoft Graph endpoints; no field-level mapping exists",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(exchangeWebServicesRecord);
