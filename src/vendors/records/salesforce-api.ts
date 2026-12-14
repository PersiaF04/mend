import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** Oldest Salesforce API version with no retirement scheduled (41.0 onward). */
export const SALESFORCE_SAFE_VERSION = "41.0";

/** Endpoint prefixes that carry the API version: REST, SOAP partner, SOAP enterprise, Bulk. */
const SURFACES = ["/services/data/v", "/services/Soap/u/", "/services/Soap/c/", "/services/async/"];

/** A retired version answers REST 410 GONE, SOAP 500 UNSUPPORTED_API_VERSION, Bulk 400 InvalidVersion. */
export function versionReplacements(first: number, last: number): FieldReplacement[] {
  const replacements: FieldReplacement[] = [];
  for (let version = first; version <= last; version++) {
    for (const surface of SURFACES) {
      replacements.push({
        from: `${surface}${version}.0`,
        to: `${surface}${SALESFORCE_SAFE_VERSION}`,
        kind: "move",
      });
    }
  }
  return replacements;
}

/** Retired and unavailable as of Summer '25 (announced 20 Oct 2020). */
export const salesforceApi21To30: VendorChangeRecord = {
  id: "salesforce-api-v21-v30-retired",
  vendor: "Salesforce",
  title: "Salesforce retires SOAP, REST and Bulk API versions 21.0 to 30.0",
  announcedAt: "2020-10-20",
  // Summer '25 release; the article names the release, not a day.
  effectiveAt: "2025-06-13",
  changelogUrl: "https://help.salesforce.com/s/articleView?id=000389618&type=1",
  replacements: versionReplacements(21, 30),
  platforms: ["n8n", "make", "zapier"],
};

/** Deprecated from Summer '27, retired from Summer '28 (announced 30 Apr 2026). */
export const salesforceApi31To40: VendorChangeRecord = {
  id: "salesforce-api-v31-v40-retirement",
  vendor: "Salesforce",
  title: "Salesforce retires SOAP, REST and Bulk API versions 31.0 to 40.0",
  announcedAt: "2026-04-30",
  // Summer '28 release; no day announced yet.
  effectiveAt: "2028-06-01",
  changelogUrl: "https://help.salesforce.com/s/articleView?id=005321531&type=1",
  replacements: versionReplacements(31, 40),
  platforms: ["n8n", "make", "zapier"],
};

registerChange(salesforceApi21To30);
registerChange(salesforceApi31To40);
