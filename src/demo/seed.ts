/**
 * The demo world, until lane 0's fixture lands: 7 workflows that read invoice.subscription
 * across 3 clients and 3 platforms, the Basil change, 2 past fixes for memory to match,
 * and 50 recorded runs of the live n8n workflow. `reset` empties the collections first.
 */
import type { Db } from "mongodb";
import { COLLECTIONS, collections } from "../core/db.ts";
import type { Fix, Platform, Run, VendorChange, Workflow } from "../core/types.ts";
import { recordedInvoices } from "./proof.ts";

const FIELD = "invoice.subscription";
const at = (d: number, h = 9) => new Date(Date.UTC(2026, 11, d, h));

const AFFECTED: [string, Platform, string][] = [
  ["Acme Gym", "n8n", "Invoice to renewal deal"],
  ["Acme Gym", "make", "Membership upgrade email"],
  ["Acme Gym", "zapier", "Failed payment Slack alert"],
  ["Basil Bakery", "n8n", "Subscription box shipping"],
  ["Basil Bakery", "zapier", "Monthly revenue sheet"],
  ["Northwind Physio", "make", "Plan renewal reminder"],
  ["Northwind Physio", "n8n", "Invoice to accounting"],
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function demoWorkflows(): Workflow[] {
  return AFFECTED.map(([client, platform, name]) => ({
    _id: `wf-${slug(client)}-${platform}-${slug(name)}`,
    platform,
    externalId: client === "Acme Gym" && platform === "n8n" ? "3uYBw1cQvJGTzd5G" : `ext-${slug(name)}`,
    client,
    name,
    version: 1,
    vendors: ["stripe"],
    fieldPaths: [FIELD],
    nodes: [{ name: "Map invoice", type: `${platform}.set`, vendor: "stripe", fieldPaths: [FIELD] }],
  }));
}

export const BASIL: VendorChange = {
  _id: "chg-stripe-basil",
  vendor: "stripe",
  version: "2025-03-31.basil",
  title: "Invoices: subscription moved under parent.subscription_details",
  removedFieldPaths: [FIELD],
  changedFieldPaths: [],
  replacements: [{ from: FIELD, to: "invoice.parent.subscription_details.subscription", note: "only when parent.type is subscription_details" }],
  sourceUrl: "https://docs.stripe.com/changelog",
  publishedAt: at(14),
};

export function pastFixes(): Fix[] {
  return [
    ["fix-past-hubspot", "wf-past-hubspot", "HubSpot deal owner moved: read owner from associations, not a renamed field"],
    ["fix-past-stripe-charge", "wf-past-stripe-charge", "Stripe charge.invoice removed: look up the invoice from the payment, guard one-off charges"],
  ].map(([_id, workflowId, summary]) => ({
    _id: _id!, workflowId: workflowId!, kind: "structural" as const, summary: summary!,
    searchText: `${summary} stripe ${FIELD} removed`,
    patches: [{ node: "Map invoice", before: `={{ $json.${FIELD} }}`, after: "guarded parent read" }],
    createdAt: at(2), approvedBy: "Persia", approvedAt: at(2, 10),
  }));
}

export function demoRuns(workflowId: string): Run[] {
  return recordedInvoices().map((r, i) => ({
    _id: r.runId, workflowId, client: "Acme Gym", platform: "n8n", startedAt: at(1 + (i % 13), 8 + (i % 9)),
    status: "success", vendorApiVersion: "2025-02-24.acacia", steps: [{ node: "Webhook", input: {}, output: r.input }],
  }));
}

export async function reset(db: Db): Promise<void> {
  await Promise.all(Object.values(COLLECTIONS).map((name) => db.collection(name).deleteMany({})));
}

export async function seed(db: Db): Promise<{ workflows: number; runs: number; fixes: number }> {
  const c = collections(db);
  const workflows = demoWorkflows();
  const runs = demoRuns(workflows[0]!._id);
  const fixes = pastFixes();
  await c.workflows.insertMany(workflows);
  await c.vendorChanges.insertOne(BASIL);
  await c.fixes.insertMany(fixes);
  await c.runs.insertMany(runs);
  return { workflows: workflows.length, runs: runs.length, fixes: fixes.length };
}
