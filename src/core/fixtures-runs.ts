/** Recorded runs, the Basil change and the 2 past fixes for the demo world in ./fixtures.ts. */
import type { Fix, Run, VendorChange, Workflow } from "./types.ts";
import { AGENCY, CLIENTS, NEW_PATH, NOW, OLD_PATH, rng, workflows } from "./fixtures.ts";

/** A pre-Basil (acacia) `invoice.paid` event; one-off invoices have subscription null. */
function oldInvoiceEvent(n: number, oneOff: boolean, amount: number) {
  const id = `in_old_${String(n).padStart(4, "0")}`;
  return { type: "invoice.paid", data: { object: { id, object: "invoice", amount_paid: amount, billing_reason: oneOff ? "manual" : "subscription_cycle", subscription: oneOff ? null : `sub_${(n * 7919).toString(36)}` } } };
}

/** Acme Gym's n8n "send invoice" workflow, the one the storyline proves. */
export const DEMO_WORKFLOW = "wf-acme-n8n-send-invoice";

function runs(affected: Workflow[]): Run[] {
  const out: Run[] = [];
  affected.forEach((w, wi) => {
    const r = rng(100 + wi);
    const [trigger, map] = w.nodes;
    for (let i = 0; i < 50; i++) {
      const n = wi * 50 + i;
      // The seed draws 8 one-offs for the demo workflow; run 40 makes it the 9 the story tells (41/50).
      const oneOff = r() < 0.18 || (w._id === DEMO_WORKFLOW && i === 40);
      const ev = oldInvoiceEvent(n, oneOff, Math.round(2000 + r() * 18000));
      const inv = ev.data.object;
      const input = w.platform === "n8n" ? { body: ev } : ev;
      out.push({
        _id: `run-${w._id.slice(3)}-${String(i).padStart(2, "0")}`, workflowId: w._id, client: w.client, platform: w.platform,
        startedAt: new Date(NOW - (50 - i) * 6 * 3600_000 - Math.floor(r() * 3600_000)), status: "success",
        vendorApiVersion: "2025-02-24.acacia",
        steps: [
          { node: trigger!.name, input: null, output: input },
          { node: map!.name, input, output: { invoiceId: inv.id, subscriptionId: inv.subscription, amount: inv.amount_paid } },
        ],
      });
    }
  });
  return out;
}

export const BASIL: VendorChange = {
  _id: "change-stripe-basil", vendor: "stripe", version: "2025-03-31.basil",
  title: "Invoices: subscription moved under parent.subscription_details",
  removedFieldPaths: [OLD_PATH], changedFieldPaths: ["invoice.parent"],
  replacements: [{ from: OLD_PATH, to: NEW_PATH, note: "Only set when invoice.parent.type is \"subscription_details\"; one-off invoices have parent null." }],
  // TODO(lane 0): confirm the exact Basil changelog entry URL (docs.stripe.com is not reachable from the build sandbox).
  sourceUrl: "https://docs.stripe.com/changelog/basil",
  publishedAt: new Date("2025-03-31T00:00:00Z"),
};

function fixes(handFixed: Workflow[]): Fix[] {
  const inv = "$json.data.object";
  const after = `{{ ${inv}.parent?.type === 'subscription_details' ? ${inv}.parent.subscription_details.subscription : null }}`;
  return handFixed.map((w, i) => ({
    _id: `fix-${w._id.slice(3)}-basil`, workflowId: w._id, changeId: BASIL._id, kind: "structural",
    summary: `${w.client} · ${w.name}: read the subscription id from invoice.parent.subscription_details, and treat one-off invoices (no parent) as one-off sales.`,
    searchText: `stripe 2025-03-31.basil ${OLD_PATH} undefined ${i ? "Cannot read properties of undefined (reading 'subscription')" : "subscription id is empty"} -> ${NEW_PATH} invoice.parent.type subscription_details one-off invoice`,
    patches: [{ node: "Map fields", before: `{{ ${inv}.subscription }}`, after }],
    createdAt: new Date(NOW - (40 - i * 9) * 86400_000), approvedBy: "Persia", approvedAt: new Date(NOW - (40 - i * 9) * 86400_000 + 3600_000),
  }));
}

export function generateFixtures() {
  const wfs = workflows();
  const affected = wfs.filter((w) => w.fieldPaths.includes(OLD_PATH));
  const handFixed = wfs.filter((w) => w.version === 2);
  return { agency: { name: AGENCY, clients: [...CLIENTS] }, workflows: wfs, runs: runs(affected), vendorChanges: [BASIL], fixes: fixes(handFixed) };
}
