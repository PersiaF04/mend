/**
 * The demo world: lane 0's fixture workflows (7 read invoice.subscription across 3 clients
 * and 3 platforms), the Basil change, 2 past fixes for memory to match,
 * and 50 recorded runs of the live n8n workflow. `reset` empties the collections first.
 */
import type { Db } from "mongodb";
import { COLLECTIONS, collections } from "../core/db.ts";
import { DEMO_WORKFLOW_ID, OLD_PATH as FIELD, workflows } from "../core/fixtures.ts";
import type { Fix, Run, VendorChange, Workflow } from "../core/types.ts";
import { recordedInvoices } from "./proof.ts";

const at = (d: number, h = 9) => new Date(Date.UTC(2026, 11, d, h));

/** Lane 0's 23 workflows across 3 clients; 7 of them read invoice.subscription. */
export const demoWorkflows = (): Workflow[] => workflows();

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
  const wfs = demoWorkflows();
  const runs = demoRuns(DEMO_WORKFLOW_ID);
  const fixes = pastFixes();
  await c.workflows.insertMany(wfs);
  await c.vendorChanges.insertOne(BASIL);
  await c.fixes.insertMany(fixes);
  await c.runs.insertMany(runs);
  return { workflows: wfs.length, runs: runs.length, fixes: fixes.length };
}
