/**
 * The blast-radius fixture: Stripe Basil against 3 clients x 3 platforms.
 * 7 workflows read `invoice.subscription` (or under it); 2 decoys don't.
 * Used by the impact tests and as a seed until lane 0's demo fixture lands.
 */
import { VendorChangeSchema, WorkflowSchema, type Platform, type Workflow } from "../core/types.ts";

export const BASIL = VendorChangeSchema.parse({
  _id: "chg-stripe-basil",
  vendor: "stripe",
  version: "2025-03-31.basil",
  title: "Invoices: subscription moved under parent.subscription_details",
  removedFieldPaths: ["invoice.subscription"],
  changedFieldPaths: [],
  replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }],
  sourceUrl: "https://docs.stripe.com/changelog/basil",
  publishedAt: "2025-03-31",
});

const NODE_TYPE: Record<Platform, { raw: string; native: string }> = {
  n8n: { raw: "n8n-nodes-base.webhook", native: "n8n-nodes-base.stripeTrigger" },
  make: { raw: "http:ActionSendData", native: "stripe:watchEvents" },
  zapier: { raw: "webhook:catch_hook", native: "stripe:invoice_paid" },
};

function wf(client: string, platform: Platform, name: string, fieldPath: string, raw = false, vendor = "stripe"): Workflow {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const node = { name: raw ? "Webhook" : "Stripe Trigger", type: NODE_TYPE[platform][raw ? "raw" : "native"], vendor, fieldPaths: [fieldPath] };
  return WorkflowSchema.parse({
    _id: `wf-${slug(client.split(" ")[0]!)}-${platform}-${slug(name)}`,
    platform, externalId: `${platform}-${slug(name)}`, client, name, version: 1,
    vendors: [vendor], fieldPaths: node.fieldPaths, nodes: [node],
  });
}

export const WORKFLOWS: Workflow[] = [
  wf("Acme Gym", "n8n", "Send invoice", "invoice.subscription", true),
  wf("Acme Gym", "make", "Renewal deal", "invoice.subscription"),
  wf("Acme Gym", "zapier", "Dunning email", "invoice.subscription.id", true),
  wf("Bloom Studio", "n8n", "Class pass sync", "invoice.subscription"),
  wf("Bloom Studio", "zapier", "Slack revenue ping", "invoice.subscription"),
  wf("Cobalt Dental", "make", "Plan ledger", "invoice.subscription", true),
  wf("Cobalt Dental", "n8n", "Patient plan renewals", "invoice.subscription"),
  // Decoys: a look-alike path, and another vendor's field.
  wf("Bloom Studio", "make", "Refund log", "invoice.subscription_details"),
  wf("Cobalt Dental", "zapier", "Deal stage", "deal.subscription", false, "hubspot"),
];
