/**
 * Onboarding sample data (#855): 2 clients, 3 n8n workflows each and 14 days of runs,
 * so a brand-new workspace isn't empty. Every document is stamped with the workspace and
 * `sample: true`; removeSample deletes exactly those. One workflow's latest run reports
 * success but posts a missing value, so the watch rail has a break to show.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import type { Client, Run, SampleCounts, Workflow } from "../core/types.ts";
import { productCollections } from "./db.ts";

const DAYS = 14;
const DAY = 86_400_000;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** [client, workflow, vendor, field paths, the message a good run posts]. */
const SAMPLE: Array<[string, string, string, string[], string]> = [
  ["Harbor Bakery", "Order to kitchen Slack", "shopify", ["order.name", "order.line_items"], "New order #1042: 2 sourdough, 1 rye"],
  ["Harbor Bakery", "Invoice paid to Xero", "stripe", ["invoice.id", "invoice.amount_paid"], "Paid: Harbor Bakery · £48.00"],
  ["Harbor Bakery", "Review request email", "google", ["review.rating"], "Asked Sam for a review"],
  ["Fern Physio", "Booking to calendar", "cliniko", ["appointment.starts_at", "patient.first_name"], "Booked: Alex, Tue 10:30"],
  ["Fern Physio", "Reminder SMS", "twilio", ["message.to", "message.body"], "Reminder sent to Alex for Tue 10:30"],
  ["Fern Physio", "New patient to CRM", "hubspot", ["contact.email", "contact.firstname"], "Added Jo Rivera to HubSpot"],
];
/** The workflow whose latest run succeeds but posts garbage. */
const BROKEN = "Invoice paid to Xero";

export function sampleDocs(workspaceId: string, now: Date): { clients: Client[]; workflows: Workflow[]; runs: Run[] } {
  const names = [...new Set(SAMPLE.map(([c]) => c))];
  const clients: Client[] = names.map((name) => ({
    _id: `cl-sample-${workspaceId}-${slug(name)}`, workspaceId, name, reportEmail: `ops@${slug(name)}.example`, createdAt: now, sample: true,
  }));
  const workflows: Workflow[] = SAMPLE.map(([client, name, vendor, fieldPaths], i) => ({
    _id: `wf-sample-${workspaceId}-${slug(client)}-${slug(name)}`, workspaceId, platform: "n8n", externalId: `sample${i + 1}`, client, name, version: 1,
    vendors: [vendor], fieldPaths, sample: true,
    nodes: [
      { name: "Webhook", type: "n8n-nodes-base.webhook", vendor, fieldPaths: [] },
      { name: "Map fields", type: "n8n-nodes-base.set", vendor, fieldPaths },
    ],
  }));
  const runs: Run[] = workflows.flatMap((w, i) =>
    Array.from({ length: DAYS }, (_, d): Run => {
      const garbage = w.name === BROKEN && d === 0;
      const text = garbage ? "Paid: Harbor Bakery · £undefined" : SAMPLE[i]![4];
      return {
        _id: `run-sample-${w._id.slice(10)}-${d}`, workspaceId, workflowId: w._id, client: w.client, platform: "n8n",
        startedAt: new Date(now.getTime() - d * DAY - (i + 1) * 600_000), status: "success",
        steps: [{ node: "Map fields", input: {}, output: { text, ...(garbage && { amount: null }) } }], outputText: text, sample: true,
      };
    }),
  );
  return { clients, workflows, runs };
}

/** Seeds the sample set into `workspaceId`; safe to call twice (existing ids are left alone). */
export async function seedSample(db: Db, workspaceId: string, now = new Date()): Promise<SampleCounts> {
  const docs = sampleDocs(workspaceId, now);
  const { clients } = productCollections(db);
  const c = collections(db);
  const upsert = <T extends { _id: string }>(rows: T[]) => rows.map((r) => ({ updateOne: { filter: { _id: r._id, workspaceId }, update: { $setOnInsert: r }, upsert: true } }));
  await clients.bulkWrite(upsert(docs.clients) as never);
  await c.workflows.bulkWrite(upsert(docs.workflows) as never);
  // `runs` is a time-series collection, which doesn't enforce unique _id: insert only on the first seed.
  if (!(await c.runs.findOne({ workspaceId, sample: true }, { projection: { _id: 1 } }))) await c.runs.insertMany(docs.runs);
  return { clients: docs.clients.length, workflows: docs.workflows.length, runs: docs.runs.length };
}

/** Deletes every `sample: true` client, workflow and run in `workspaceId`, and nothing else. */
export async function removeSample(db: Db, workspaceId: string): Promise<SampleCounts> {
  const c = collections(db);
  const own = { workspaceId, sample: true };
  const ids = (await c.workflows.find(own, { projection: { _id: 1 } }).toArray()).map((w) => w._id);
  // Delete runs by their time-series meta field (workflowId), then the workflows and clients.
  const runs = ids.length ? (await c.runs.deleteMany({ workflowId: { $in: ids }, ...own })).deletedCount : 0;
  const workflows = (await c.workflows.deleteMany(own)).deletedCount;
  const clients = (await productCollections(db).clients.deleteMany(own)).deletedCount;
  return { clients, workflows, runs };
}
