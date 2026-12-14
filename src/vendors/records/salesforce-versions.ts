import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** OAuth 2.0 token endpoint replacing SOAP API login() (via External Client Apps). */
export const SALESFORCE_OAUTH_TOKEN_ENDPOINT = "/services/oauth2/token";

/** First Salesforce API version where SOAP API login() is already unavailable. */
export const SALESFORCE_SOAP_LOGIN_UNAVAILABLE_FROM = "65.0";

/** SOAP WSDL surfaces in scope for the login() retirement: Enterprise (/c/) and Partner (/u/). */
const SOAP_LOGIN_SURFACES = ["/services/Soap/c/", "/services/Soap/u/"] as const;

const OAUTH_MIGRATION_GUARD =
  "Migrate to External Client App + OAuth 2.0 (JWT bearer, client credentials, or web server flow); SOAP login() unavailable in v65.0+ and retired for v31.0–v64.0 in Summer '27";

/** Generates replacements for SOAP API login() across API versions [first, last]. */
export function soapLoginReplacements(first: number, last: number): FieldReplacement[] {
  const replacements: FieldReplacement[] = [];
  for (let version = first; version <= last; version++) {
    for (const surface of SOAP_LOGIN_SURFACES) {
      replacements.push({
        from: `${surface}${version}.0#login`,
        to: SALESFORCE_OAUTH_TOKEN_ENDPOINT,
        kind: "remove",
        guard: OAUTH_MIGRATION_GUARD,
      });
    }
  }
  return replacements;
}

/**
 * Platform SOAP API login() retirement for API versions 31.0–64.0.
 * Originally published 25 Aug 2025 (updated 20 Nov 2026); already unavailable in 65.0+;
 * full retirement in Summer '27.
 */
export const salesforceSoapLoginRetirement: VendorChangeRecord = {
  id: "salesforce-soap-login-v31-v64-retirement",
  vendor: "Salesforce",
  title: "Salesforce retires Platform SOAP API login() in API versions 31.0 to 64.0",
  announcedAt: "2025-08-25",
  // Summer '27 release; the article names the release, not a day.
  effectiveAt: "2027-06-01",
  changelogUrl: "https://help.salesforce.com/s/articleView?id=005132110&type=1",
  replacements: soapLoginReplacements(31, 64),
  platforms: ["n8n", "make", "zapier"],
};

registerChange(salesforceSoapLoginRetirement);
