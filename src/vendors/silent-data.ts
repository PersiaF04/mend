/**
 * Silent-data failures: vendor behaviours where a run reports success but
 * writes wrong or missing data. Input for the proof lane's silent-null
 * detector (src/proof) — verified research, accessed 2026-12-14.
 */
export interface SilentDataFailure {
  vendor: string;
  /** Short slug for reports. */
  id: string;
  /** What silently goes wrong. */
  description: string;
  /** Vendor page that documents the behaviour. */
  source: string;
}

export const SILENT_DATA_FAILURES: readonly SilentDataFailure[] = [
  {
    vendor: "Stripe",
    id: "stripe-silent-4",
    description: "Four Stripe response patterns that succeed while emitting empty or null fields (per verified research; enumerate on review)",
    source: "https://docs.stripe.com/api",
  },
  {
    vendor: "HubSpot",
    id: "hubspot-memberships",
    description: "Membership associations return success without writing membership data",
    source: "https://developers.hubspot.com/docs/api/crm/associations",
  },
  {
    vendor: "Slack",
    id: "slack-history-cap",
    description: "conversation history capped at 15 messages without signalling truncation",
    source: "https://api.slack.com/changelog",
  },
  {
    vendor: "Shopify",
    id: "shopify-variant-cap",
    description: "products silently stop accepting variants past the 2,048-variant limit",
    source: "https://shopify.dev/docs/api",
  },
  {
    vendor: "Meta",
    id: "meta-delivery-estimate",
    description: "delivery-estimate fields and date_format return success with absent/renamed fields",
    source: "https://developers.facebook.com/docs/marketing-api",
  },
  {
    vendor: "Notion",
    id: "notion-data-sources",
    description: "data-source lookups succeed against renamed/moved sources and return nothing",
    source: "https://developers.notion.com/",
  },
  {
    vendor: "QuickBooks",
    id: "quickbooks-minorversion",
    description: "minorversion silently changes response shapes on the same endpoint",
    source: "https://developer.intuit.com/app/developer/qbo/docs/develop",
  },
];
