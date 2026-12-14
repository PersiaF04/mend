import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** Latest Meta Graph API version (per Meta Platform Versioning docs). */
export const META_GRAPH_SAFE_VERSION = "v27.0";

const GRAPH_BASE = "https://graph.facebook.com";

/**
 * Graph API versions with published expiration dates in 2026–2028
 * (verified on https://developers.facebook.com/docs/graph-api/changelog/versions/).
 * Calls to an expired version auto-upgrade to the next oldest usable version,
 * which silently applies breaking field/metric removals to unmigrated workflows.
 */
const SCHEDULED_VERSIONS: ReadonlyArray<readonly [version: string, expiresAt: string]> = [
  ["v18.0", "2026-01-26"],
  ["v19.0", "2026-05-21"],
  ["v20.0", "2026-09-24"],
  ["v21.0", "2027-01-21"],
  ["v22.0", "2027-05-20"],
  ["v23.0", "2027-10-08"],
  ["v24.0", "2028-02-18"],
  ["v25.0", "2028-07-29"],
];

const replacements: FieldReplacement[] = SCHEDULED_VERSIONS.map(([version, expiresAt]) => ({
  from: `${GRAPH_BASE}/${version}`,
  to: `${GRAPH_BASE}/${META_GRAPH_SAFE_VERSION}`,
  kind: "move",
  guard: `${version} expires ${expiresAt}; expired calls auto-upgrade to the next oldest usable version`,
}));

/**
 * Meta Graph API 2-year version expiration schedule.
 * v21.0 is the next cutoff (expires 2027-01-21, two years after v22.0's 2025-01-21 release).
 */
export const metaGraphVersionsRecord: VendorChangeRecord = {
  id: "meta-graph-versions",
  vendor: "Meta",
  title: "Meta Graph API version expirations (v18.0–v25.0; next: v21.0 on 2027-01-21)",
  announcedAt: "2025-01-21",
  effectiveAt: "2027-01-21",
  changelogUrl: "https://developers.facebook.com/docs/graph-api/changelog/versions/",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(metaGraphVersionsRecord);
