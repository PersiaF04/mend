import type { VendorChangeRecord } from "./types.ts";

/** A dated vendor API change: when the old behaviour stops, and where the vendor says so. */
export interface Deadline {
  vendor: string;
  changeId: string;
  /** ISO date (YYYY-MM-DD) the change takes effect or the old version is sunset. */
  deadline: string;
  /** Vendor page that states the date. */
  source: string;
  /** "month" when the vendor names only the month; the date is then the 1st. */
  precision?: "month";
  /** True when the vendor names a season/quarter, not a date; `deadline` is the midpoint. */
  approx?: boolean;
}

const HUBSPOT_LEGACY = "https://developers.hubspot.com/changelog/legacy-apis-and-legacy-apps-whats-going-unsupported-and-when";
const SHOPIFY_VERSIONS = "https://shopify.dev/docs/api/usage/versioning";
const META_GRAPH = "https://developers.facebook.com/docs/graph-api/changelog";
const OPENAI_DEPRECATIONS = "https://developers.openai.com/api/docs/deprecations";
const GOOGLE_ADS = "https://developers.google.com/google-ads/api/docs/migration/summaries";
const MICROSOFT_EWS = "https://learn.microsoft.com/en-us/exchange/client-developer/exchange-web-services/ews-api-versions";

/** Known 2027-and-later deadlines, read from each vendor's own pages on 14 Dec 2026. */
export const DEADLINES: readonly Deadline[] = [
  { vendor: "Shopify", changeId: "shopify-admin-2026-01-unsupported", deadline: "2027-01-01", source: SHOPIFY_VERSIONS },
  { vendor: "OpenAI", changeId: "openai-gpt4o-snapshots-shutdown", deadline: "2027-01-14", source: OPENAI_DEPRECATIONS },
  { vendor: "Meta", changeId: "meta-graph-v21-expires", deadline: "2027-01-21", source: META_GRAPH },
  { vendor: "HubSpot", changeId: "hubspot-2027-03-endpoint-changes", deadline: "2027-01-04", source: "https://developers.hubspot.com/changelog/sweeping-changes-to-2027.03-api-endpoints" },
  { vendor: "HubSpot", changeId: "hubspot-quote-pdf-readiness", deadline: "2027-03-09", source: "https://developers.hubspot.com/changelog/custom-coded-quote-modules-must-signal-readiness-for-pdf-capture" },
  { vendor: "OpenAI", changeId: "openai-deprecations-feb-2027", deadline: "2027-02-26", source: OPENAI_DEPRECATIONS },
  { vendor: "Google", changeId: "google-ads-v23-sunset", deadline: "2027-02-01", source: GOOGLE_ADS, precision: "month" },
  { vendor: "HubSpot", changeId: "hubspot-v4-apis-unsupported", deadline: "2027-03-30", source: HUBSPOT_LEGACY },
  { vendor: "Microsoft", changeId: "exchange-web-services-shutdown", deadline: "2027-04-01", source: MICROSOFT_EWS },
  { vendor: "Shopify", changeId: "shopify-admin-2026-04-unsupported", deadline: "2027-04-01", source: SHOPIFY_VERSIONS },
  { vendor: "Meta", changeId: "meta-graph-v22-expires", deadline: "2027-05-20", source: META_GRAPH },
  { vendor: "Salesforce", changeId: "salesforce-api-31-40-unsupported", deadline: "2027-06-01", source: "https://help.salesforce.com/s/articleView?id=000354473&type=1", approx: true },
  { vendor: "Shopify", changeId: "shopify-admin-2026-07-unsupported", deadline: "2027-07-01", source: SHOPIFY_VERSIONS },
  { vendor: "HubSpot", changeId: "hubspot-v1-v3-apis-unsupported", deadline: "2027-09-01", source: HUBSPOT_LEGACY, precision: "month" },
  { vendor: "HubSpot", changeId: "hubspot-legacy-apps-unsupported", deadline: "2027-09-01", source: HUBSPOT_LEGACY, precision: "month" },
  { vendor: "Shopify", changeId: "shopify-admin-2026-10-unsupported", deadline: "2027-10-01", source: SHOPIFY_VERSIONS },
  { vendor: "Meta", changeId: "meta-graph-v23-expires", deadline: "2027-10-08", source: META_GRAPH },
  { vendor: "Shopify", changeId: "shopify-admin-2027-01-unsupported", deadline: "2028-01-01", source: SHOPIFY_VERSIONS },
  { vendor: "Meta", changeId: "meta-graph-v24-expires", deadline: "2028-02-18", source: META_GRAPH },
  { vendor: "Meta", changeId: "meta-graph-v25-expires", deadline: "2028-07-29", source: META_GRAPH },
];

const DAY_MS = 86_400_000;

/** Whole days from `now` until the start (UTC) of `date`; 0 on the day itself, negative once past. */
export function daysUntil(date: string, now: Date): number {
  const target = Date.parse(date.slice(0, 10));
  if (Number.isNaN(target)) throw new Error(`Invalid deadline date "${date}"`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / DAY_MS);
}

/** Deadlines from today up to `withinDays` ahead, soonest first. */
export function upcoming(now: Date, withinDays: number, deadlines: readonly Deadline[] = DEADLINES): Deadline[] {
  return deadlines
    .filter((entry) => {
      const days = daysUntil(entry.deadline, now);
      return days >= 0 && days <= withinDays;
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
}

/** Calendar entries for registered vendor changes that take effect in 2027 or later. */
export function deadlinesFrom(records: readonly VendorChangeRecord[]): Deadline[] {
  return records
    .filter((record) => record.effectiveAt.slice(0, 10) >= "2027-01-01")
    .map((record) => ({ vendor: record.vendor, changeId: record.id, deadline: record.effectiveAt.slice(0, 10), source: record.changelogUrl }));
}
