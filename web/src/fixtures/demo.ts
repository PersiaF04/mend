import type { Approval, Fix, Impact, Proof, VendorChange, Workflow } from "@core/types";
import type { WatchRun, WatchSummary } from "../lib/hooks.ts";

// Fixture data for the seeded demo world. Pages use it only when /api is unreachable,
// so the stage never renders blank. The /map route lights the 7 workflows these impacts hit.
export const demoChange: VendorChange = {
  _id: "chg-stripe-basil",
  vendor: "stripe",
  version: "2025-03-31.basil",
  title: "Stripe removes invoice.subscription",
  removedFieldPaths: ["invoice.subscription"],
  changedFieldPaths: [],
  replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }],
  sourceUrl: "https://docs.stripe.com/changelog/basil",
  publishedAt: new Date("2025-03-31T00:00:00Z"),
};

const workflow = (id: string, client: string, platform: Workflow["platform"], name: string): Workflow => ({
  _id: id,
  platform,
  externalId: id,
  client,
  name,
  version: 1,
  vendors: ["stripe"],
  fieldPaths: ["invoice.subscription"],
  nodes: [{ name: "Read invoice", type: `${platform}.stripe`, vendor: "stripe", fieldPaths: ["invoice.subscription"] }],
});

export const demoWorkflows: Workflow[] = [
  workflow("wf-acme-n8n", "Acme Ltd", "n8n", "Send invoice"),
  workflow("wf-acme-make", "Acme Ltd", "make", "Renewal alerts"),
  workflow("wf-acme-zapier", "Acme Ltd", "zapier", "New leads to sheet"),
  workflow("wf-bronte-n8n", "Brontë Bakery", "n8n", "Weekly invoice batch"),
  workflow("wf-bronte-make", "Brontë Bakery", "make", "Subscription reminders"),
  workflow("wf-bronte-zapier", "Brontë Bakery", "zapier", "Order pings"),
  workflow("wf-castor-n8n", "Castor & Finch", "n8n", "Renewal alerts"),
  workflow("wf-castor-zapier", "Castor & Finch", "zapier", "Unpaid invoice reminders"),
];

const hit = (workflowId: string): Impact => {
  const workflow = demoWorkflows.find((w) => w._id === workflowId)!;
  return {
    _id: `impact-${workflowId}`,
    changeId: demoChange._id,
    workflowId,
    client: workflow.client,
    platform: workflow.platform,
    node: workflow.nodes[0].name,
    fieldPath: "invoice.subscription",
    severity: "high",
    detectedAt: new Date("2026-12-14T12:00:00Z"),
  };
};

export const demoImpacts: Impact[] = demoWorkflows
  .filter((workflow) => workflow._id !== "wf-bronte-zapier")
  .map((workflow) => hit(workflow._id));

export const demoFix: Fix = {
  _id: "fix-stripe-basil-structural",
  workflowId: demoImpacts[0].workflowId,
  changeId: demoChange._id,
  kind: "structural",
  summary: "Read the subscription id from its new Stripe location.",
  searchText: "stripe 2025-03-31.basil invoice.subscription",
  patches: [{ node: "Read invoice", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription" }],
  createdAt: new Date("2026-12-14T12:05:00Z"),
};

export const demoProof: Proof = {
  _id: "proof-stripe-basil-structural",
  fixId: demoFix._id,
  workflowId: demoFix.workflowId,
  mode: "offline",
  runs: Array.from({ length: 50 }, (_, i) => ({ runId: `run-${i + 1}`, passed: true, checks: [] })),
  passed: 50,
  failed: 0,
  verdict: "green",
  createdAt: new Date("2026-12-14T12:10:00Z"),
};

export const demoApproval: Approval = {
  _id: "approval-stripe-basil",
  fixId: demoFix._id,
  proofId: demoProof._id,
  decision: "approved",
  by: "demo",
  channel: "app",
  decidedAt: new Date("2026-12-14T12:15:00Z"),
};

export const demoVersion = { version: "demo", sha: "fixture" };

// #705 calm home: what Mend checked today. Pairs with /api/watch/summary (lane O).
const MIN = 60_000;
const H = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

export const demoWatch: WatchSummary = {
  runsCheckedToday: 41,
  outputsCheckedToday: 23,
  wrongToday: 0,
  lastCheckedAt: new Date(Date.now() - 12_000).toISOString(),
  recent: [
    { workflow: "Renewal alerts", client: "Acme Ltd", platform: "make", at: ago(2 * MIN), outputText: "Renewal due: Meridian Physio · £410 · 3 Jan", ok: true },
    { workflow: "New leads to sheet", client: "Acme Ltd", platform: "zapier", at: ago(11 * MIN), outputText: "Row 88: Meridian Physio → inbound sheet", ok: true },
    { workflow: "Unpaid invoice reminders", client: "Castor & Finch", platform: "zapier", at: ago(22 * MIN), outputText: "Reminder sent: INV-218 · 3 days overdue", ok: true },
    { workflow: "Order pings", client: "Brontë Bakery", platform: "zapier", at: ago(32 * MIN), outputText: "New order #1051 — baguette x8", ok: true },
    { workflow: "Weekly invoice batch", client: "Brontë Bakery", platform: "n8n", at: ago(40 * MIN), outputText: "Posted 12 invoices to #billing", ok: true },
    { workflow: "Order pings", client: "Brontë Bakery", platform: "zapier", at: ago(48 * MIN), outputText: "New order #1047 — rye x2, sourdough x4", ok: false },
    { workflow: "Renewal alerts", client: "Acme Ltd", platform: "make", at: ago(62 * MIN), outputText: "Renewal due: Castor & Finch · £190 · 24 Dec", ok: true },
    { workflow: "Unpaid invoice reminders", client: "Castor & Finch", platform: "zapier", at: ago(3 * H + 5 * MIN), outputText: "Reminder queued: INV-221 · 7 days overdue", ok: true },
    { workflow: "New leads to sheet", client: "Acme Ltd", platform: "zapier", at: ago(3 * H + 20 * MIN), outputText: "Row 87: Castor & Finch → inbound sheet", ok: true },
    { workflow: "Order pings", client: "Brontë Bakery", platform: "zapier", at: ago(4 * H), outputText: "New order #1042 — sourdough x6, seeded x2", ok: true },
    { workflow: "Weekly invoice batch", client: "Brontë Bakery", platform: "n8n", at: ago(4 * H + 10 * MIN), outputText: "Posted 41 invoices to #billing", ok: true },
    { workflow: "Renewal alerts", client: "Acme Ltd", platform: "make", at: ago(5 * H), outputText: "Renewal due: Brontë Bakery · £340 · 21 Dec", ok: true },
  ],
  healthy: 1,
  unknown: 0,
  broken: 7,
};

// #809 fixture threads, keyed by the fixture workflow ids on /clients and
// /workflows. A torn tick mid-thread leaves a stitch; the at-risk rows end torn.
const thread = (workflow: string, client: string, platform: string, torn: number[] = []): WatchRun[] =>
  Array.from({ length: 12 }, (_, i) => ({
    workflow, client, platform,
    at: new Date(Date.now() - (12 - i) * 86_400_000).toISOString(),
    outputText: `${workflow} posted for ${client}`,
    ok: !torn.includes(i),
    seeded: true,
  }));

export const demoThreads: Record<string, WatchRun[]> = {
  "wf-acme-invoice": thread("Send invoice", "Acme Gym", "n8n", [11]),
  "wf-acme-n8n-send-invoice": thread("Send invoice", "Acme Gym", "n8n", [11]),
  "wf-acme-renewal": thread("Renewal reminder", "Acme Gym", "make", [6]),
  "wf-acme-make-renewal-reminder": thread("Renewal reminder", "Acme Gym", "make", [6]),
  "wf-acme-churn": thread("Member churn alert", "Acme Gym", "zapier"),
  "wf-acme-zapier-member-churn-alert": thread("Member churn alert", "Acme Gym", "zapier"),
  "wf-bloom-plan": thread("Plan invoice to Xero", "Bloom Dental", "n8n", [11]),
  "wf-bloom-n8n-plan-invoice-to-xero": thread("Plan invoice to Xero", "Bloom Dental", "n8n", [11]),
  "wf-bloom-sms": thread("Appointment reminder SMS", "Bloom Dental", "make"),
  "wf-bloom-make-appointment-reminder-sms": thread("Appointment reminder SMS", "Bloom Dental", "make"),
  "wf-bloom-review": thread("Review request", "Bloom Dental", "n8n"),
  "wf-kite-mrr": thread("MRR to Google Sheets", "Kite SaaS", "make", [11]),
  "wf-kite-make-mrr-to-google-sheets": thread("MRR to Google Sheets", "Kite SaaS", "make", [11]),
  "wf-kite-dunning": thread("Dunning email", "Kite SaaS", "n8n", [5]),
  "wf-kite-n8n-dunning-email": thread("Dunning email", "Kite SaaS", "n8n", [5]),
  "wf-kite-trial": thread("Trial signup to Slack", "Kite SaaS", "zapier"),
  "wf-kite-zapier-churn-survey": thread("Churn survey", "Kite SaaS", "zapier"),
};
