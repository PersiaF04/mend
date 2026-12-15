/**
 * The demo world, generated from a seeded RNG so `npm run fixtures` is reproducible:
 * agency Northlight Automation, clients Acme Gym, Bloom Dental and Kite SaaS, 23 workflows on
 * n8n, Make and Zapier. 7 read invoice.subscription (Stripe Basil breaks them). 2 Kite SaaS
 * workflows were already hand-fixed to the new path: those are the 2 past fixes in memory.
 * Runs, the Basil change and the fixes are generated in ./fixtures-runs.ts.
 */
import { readFileSync } from "node:fs";
import type { Platform, Workflow, WorkflowNode } from "./types.ts";

export const AGENCY = "Northlight Automation";
export const CLIENTS = ["Acme Gym", "Bloom Dental", "Kite SaaS"] as const;
export const DEMO_WORKFLOW_ID = "wf-acme-n8n-send-invoice";
export const DEMO_N8N_ID = "3uYBw1cQvJGTzd5G";
export const OLD_PATH = "invoice.subscription";
export const NEW_PATH = "invoice.parent.subscription_details.subscription";
export const NOW = Date.parse("2026-12-14T09:00:00Z");

/** mulberry32: a tiny deterministic RNG. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const CLIENT_SLUG: Record<string, string> = { "Acme Gym": "acme", "Bloom Dental": "bloom", "Kite SaaS": "kite" };
const TRIGGER: Record<Platform, string> = { n8n: "Webhook", make: "Watch events", zapier: "New event" };
const TYPE: Record<Platform, [string, string]> = {
  n8n: ["n8n-nodes-base.webhook", "n8n-nodes-base.set"],
  make: ["stripe:watchEvents", "builtin:SetVariables"],
  zapier: ["stripe.new_invoice", "formatter.utilities"],
};

function wf(client: string, platform: Platform, name: string, vendor: string, paths: string[], extra: Partial<Workflow> = {}): Workflow {
  const nodes: WorkflowNode[] = [
    { name: TRIGGER[platform], type: TYPE[platform][0], vendor, fieldPaths: [] },
    { name: "Map fields", type: TYPE[platform][1], vendor, fieldPaths: paths },
  ];
  return {
    _id: `wf-${CLIENT_SLUG[client]}-${platform}-${slug(name)}`, platform, externalId: "", client, name, version: 1,
    vendors: [vendor], fieldPaths: paths, nodes, ...extra,
  };
}

/** The live n8n workflow from the brief, as n8n JSON. */
export function demoDefinition(subscriptionExpr = "={{ $json.body.data.object.subscription }}") {
  const at = (x: number) => [x, 300];
  return {
    id: DEMO_N8N_ID, name: "Mend demo: Acme Gym invoice to renewal deal", active: false,
    nodes: [
      { name: "Webhook", type: "n8n-nodes-base.webhook", position: at(0), parameters: { httpMethod: "POST", path: "mend-demo-acme-invoice" } },
      { name: "Map invoice to deal", type: "n8n-nodes-base.set", position: at(220), parameters: { assignments: { assignments: [
        { name: "invoiceId", type: "string", value: "={{ $json.body.data.object.id }}" },
        { name: "subscriptionId", type: "string", value: subscriptionExpr },
        { name: "amount", type: "number", value: "={{ $json.body.data.object.amount_paid }}" },
      ] } } },
      { name: "Has subscription id?", type: "n8n-nodes-base.if", position: at(440), parameters: { conditions: { conditions: [{ leftValue: "={{ $json.subscriptionId }}", operator: { type: "string", operation: "notEmpty" } }] } } },
      { name: "Record renewal deal", type: "n8n-nodes-base.noOp", position: [660, 200], parameters: {} },
      { name: "Fail: no subscription id", type: "n8n-nodes-base.stopAndError", position: [660, 400], parameters: { errorMessage: "=Renewal deal has no subscription id (invoice {{ $json.invoiceId }})" } },
    ],
    connections: {
      Webhook: { main: [[{ node: "Map invoice to deal", type: "main", index: 0 }]] },
      "Map invoice to deal": { main: [[{ node: "Has subscription id?", type: "main", index: 0 }]] },
      "Has subscription id?": { main: [[{ node: "Record renewal deal", type: "main", index: 0 }], [{ node: "Fail: no subscription id", type: "main", index: 0 }]] },
    },
  };
}

export function workflows(): Workflow[] {
  const sub = [OLD_PATH, "invoice.id", "invoice.amount_paid"];
  const moved = [NEW_PATH, "invoice.parent.type", "invoice.id", "invoice.amount_paid"];
  const demo = wf("Acme Gym", "n8n", "Send invoice", "stripe", sub, { _id: DEMO_WORKFLOW_ID, externalId: DEMO_N8N_ID, definition: demoDefinition() });
  demo.nodes = [
    { name: "Webhook", type: "n8n-nodes-base.webhook", vendor: "stripe", fieldPaths: [] },
    { name: "Map invoice to deal", type: "n8n-nodes-base.set", vendor: "stripe", fieldPaths: sub },
    { name: "Has subscription id?", type: "n8n-nodes-base.if", fieldPaths: [] },
  ];
  const affected = [
    demo,
    wf("Acme Gym", "make", "Renewal reminder", "stripe", sub),
    wf("Acme Gym", "zapier", "Member churn alert", "stripe", sub),
    wf("Bloom Dental", "n8n", "Plan invoice to Xero", "stripe", sub),
    wf("Bloom Dental", "zapier", "Patient plan renewal email", "stripe", sub),
    wf("Kite SaaS", "make", "MRR to Google Sheets", "stripe", sub),
    wf("Kite SaaS", "zapier", "Seat change to HubSpot", "stripe", sub),
  ];
  const handFixed = [
    wf("Kite SaaS", "n8n", "Invoice to HubSpot deal", "stripe", moved, { version: 2 }),
    wf("Kite SaaS", "n8n", "Dunning email", "stripe", moved, { version: 2 }),
  ];
  const other: Array<[string, Platform, string, string, string[]]> = [
    ["Acme Gym", "n8n", "Class booking to calendar", "mindbody", ["booking.class_id", "booking.start"]],
    ["Acme Gym", "make", "New member welcome", "hubspot", ["contact.email", "contact.firstname"]],
    ["Acme Gym", "zapier", "Lead form to CRM", "typeform", ["form_response.answers"]],
    ["Acme Gym", "n8n", "Refund to Slack", "stripe", ["charge.amount_refunded", "charge.customer"]],
    ["Bloom Dental", "make", "Appointment reminder SMS", "twilio", ["message.to", "message.body"]],
    ["Bloom Dental", "n8n", "Review request", "google", ["review.rating"]],
    ["Bloom Dental", "zapier", "New patient to Dentally", "dentally", ["patient.id", "patient.email"]],
    ["Bloom Dental", "make", "Card payment receipt", "stripe", ["payment_intent.amount", "payment_intent.receipt_email"]],
    ["Kite SaaS", "zapier", "Trial signup to Slack", "slack", ["user.email"]],
    ["Kite SaaS", "make", "Support ticket triage", "intercom", ["conversation.id", "conversation.tags"]],
    ["Kite SaaS", "n8n", "Usage export to BigQuery", "segment", ["track.event", "track.properties"]],
    ["Kite SaaS", "zapier", "Churn survey", "typeform", ["form_response.answers"]],
    ["Acme Gym", "zapier", "Door access sync", "kisi", ["user.email", "group.id"]],
    ["Bloom Dental", "n8n", "Lab order tracker", "gmail", ["message.subject"]],
  ];
  const all = [...affected, ...handFixed, ...other.map(([c, p, n, v, f]) => wf(c, p, n, v, f))];
  const r = rng(7);
  for (const w of all) w.externalId ||= w.platform === "n8n" ? Math.floor(r() * 36 ** 8).toString(36).padStart(8, "x") : String(100000 + Math.floor(r() * 900000));
  // After the draw, so every other seeded value stays put: the recorded exports' definitions (#418).
  for (const w of all) {
    const definition = RECORDED[w._id] && recordedDefinition(w.platform, RECORDED[w._id]!);
    if (definition) w.definition = definition;
  }
  return all;
}

/** Seeded Make/Zapier workflows that exist as recorded exports under fixtures/; the id is the scenario/zap id. */
export const RECORDED: Record<string, string> = {
  "wf-acme-make-renewal-reminder": "110534",
  "wf-kite-make-mrr-to-google-sheets": "569300",
  "wf-acme-zapier-member-churn-alert": "155762",
  "wf-kite-zapier-seat-change-to-hubspot": "464969",
  "wf-bloom-zapier-patient-plan-renewal-email": "729125",
};

/** The blueprint or zap from fixtures/<platform>/<id>.json; undefined if the file isn't deployed, so seeding never fails on it. */
function recordedDefinition(platform: Platform, id: string): unknown {
  try {
    const x = JSON.parse(readFileSync(new URL(`../../fixtures/${platform}/${id}.json`, import.meta.url), "utf8")) as { blueprint?: unknown; zap?: unknown };
    return platform === "make" ? x.blueprint : x.zap;
  } catch {
    return undefined;
  }
}
