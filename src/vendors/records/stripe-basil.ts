import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/**
 * Stripe API version 2025-03-31.basil removes top-level `invoice.subscription`
 * and moves it under `invoice.parent.subscription_details.subscription` when
 * `invoice.parent.type === "subscription_details"`.
 */
export const stripeBasilRecord: VendorChangeRecord = {
  id: "stripe-basil-invoice-subscription",
  vendor: "Stripe",
  title: "Stripe Basil removes invoice.subscription in favor of invoice.parent",
  announcedAt: "2025-03-31",
  effectiveAt: "2025-03-31",
  changelogUrl:
    "https://docs.stripe.com/changelog/basil/2025-03-31/adds-new-parent-field-to-invoicing-objects",
  replacements: [
    {
      from: "invoice.subscription",
      to: "invoice.parent.subscription_details.subscription",
      kind: "move",
      guard: "invoice.parent.type === 'subscription_details'",
    },
    {
      from: "subscription.current_period_end",
      to: "items.data[].current_period_end",
      kind: "move",
      guard: "Read the period end per subscription item; top-level field removed",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(stripeBasilRecord);
