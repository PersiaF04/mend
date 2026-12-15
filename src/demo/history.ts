/**
 * The demo workspace's run history, relative to now (#723). The recorded runs (../core/fixtures-runs.ts) are
 * pinned to 14 Dec, so home said "0 runs checked today". Demo sign-in and /api/demo/reset shift them so the
 * newest is a couple of minutes old, and give each the message its automation posts, from its fixture input.
 * Live ingest runs (#688) are never touched: only the seeded run ids are rewritten.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { generateFixtures } from "../core/fixtures-runs.ts";
import type { Run } from "../core/types.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";

const MIN = 60_000;
/** The newest seeded run lands this long before now; a refresh is a no-op while it is under 5 minutes old. */
export const NEWEST_AGE_MS = 2 * MIN;
export const FRESH_MS = 5 * MIN;

interface Posted { client: string; invoiceId: string; amount: string; oneOff: boolean }
const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What each recorded workflow posts, keyed by workflow name; a one-off invoice has no subscription. */
const MESSAGES: Record<string, (p: Posted) => string> = {
  "Send invoice": (p) => (p.oneOff ? `One-off sale recorded: ${p.client} · ${p.amount}` : `Renewal deal recorded: ${p.client} · ${p.amount}`),
  "Renewal reminder": (p) => (p.oneOff ? `Payment received: ${p.client} · ${p.amount}` : `Renewal due: ${p.client} · ${p.amount}`),
  "Member churn alert": (p) => (p.oneOff ? `One-off payment, no membership: ${p.client} · ${p.amount}` : `Membership renewed, no churn risk: ${p.client} · ${p.amount}`),
  "Plan invoice to Xero": (p) => `Xero invoice created for ${p.client}: ${p.invoiceId} · ${p.amount}`,
  "Patient plan renewal email": (p) => (p.oneOff ? `Receipt sent: ${p.client} · ${p.amount}` : `Plan renewal email sent: ${p.client} · ${p.amount}`),
  "MRR to Google Sheets": (p) => `${p.oneOff ? "One-off revenue" : "MRR"} row added: ${p.client} · ${p.amount}`,
  "Seat change to HubSpot": (p) => (p.oneOff ? `One-off charge logged in HubSpot: ${p.client} · ${p.amount}` : `Seats renewed in HubSpot: ${p.client} · ${p.amount}`),
};

function posted(run: Pick<Run, "client" | "steps">): Posted {
  const out = (run.steps.at(-1)?.output ?? {}) as { invoiceId?: string; subscriptionId?: string | null; amount?: number };
  return { client: run.client, invoiceId: String(out.invoiceId), amount: money(Number(out.amount)), oneOff: out.subscriptionId == null };
}

/** The text a run posted, from its mapped fields ({ invoiceId, subscriptionId, amount }). */
export function postedText(workflow: string, run: Pick<Run, "client" | "steps">): string {
  return (MESSAGES[workflow] ?? ((x: Posted) => `${workflow}: ${x.client} · ${x.amount}`))(posted(run));
}

/** How far each workflow's newest run sits behind the freshest one, so the threads don't all end "2 min ago" (#859). */
const LAG_MIN: Record<string, number> = {
  "wf-acme-make-renewal-reminder": 23, "wf-acme-zapier-member-churn-alert": 70, "wf-bloom-n8n-plan-invoice-to-xero": 160,
  "wf-bloom-zapier-patient-plan-renewal-email": 47, "wf-kite-make-mrr-to-google-sheets": 245, "wf-kite-zapier-seat-change-to-hubspot": 200,
};

/**
 * Past silent breaks Mend mended (#859): run index (0–49, newest 49) -> what it posted instead. Each sits inside the
 * thread's 14 newest runs and the run after it is clean, so RunThread draws a torn gap, then a stitch.
 * The recorded steps are untouched (the storyline replays them); only the posted message is garbled.
 */
const TORN: Record<string, Record<number, (p: Posted) => string>> = {
  "wf-acme-make-renewal-reminder": { 41: (p) => `Renewal due: ${p.client} · NaN`, 42: (p) => `Renewal due: ${p.client} · NaN` },
  "wf-bloom-n8n-plan-invoice-to-xero": { 45: (p) => `Xero invoice created for ${p.client}: undefined · ${p.amount}` },
  "wf-kite-make-mrr-to-google-sheets": { 39: (p) => `MRR row added: ${p.client} · null` },
};

/** The recorded runs, the freshest NEWEST_AGE_MS old and each workflow lagging by its LAG_MIN, tagged as example data. */
export function demoRuns(now: Date): Run[] {
  const f = generateFixtures();
  const names = new Map(f.workflows.map((w) => [w._id, w.name]));
  const newest = new Map<string, number>();
  for (const r of f.runs) newest.set(r.workflowId, Math.max(newest.get(r.workflowId) ?? 0, r.startedAt.getTime()));
  return f.runs.map((r) => {
    const shift = now.getTime() - NEWEST_AGE_MS - (LAG_MIN[r.workflowId] ?? 0) * MIN - newest.get(r.workflowId)!;
    const torn = TORN[r.workflowId]?.[Number(r._id.slice(-2))];
    return {
      ...r, workspaceId: DEMO_WORKSPACE_ID, startedAt: new Date(r.startedAt.getTime() + shift),
      outputText: torn ? torn(posted(r)) : postedText(names.get(r.workflowId) ?? r.workflowId, r), seeded: true,
    };
  });
}

let refreshing: Promise<{ refreshed: boolean; runs: number }> | undefined;

/** Idempotent and cheap: skips while the newest seeded run is fresh, else rewrites them in one bulkWrite. */
export function refreshDemoRuns(db: Db, now = new Date()): Promise<{ refreshed: boolean; runs: number }> {
  refreshing ??= rewrite(db, now).finally(() => (refreshing = undefined));
  return refreshing;
}

async function rewrite(db: Db, now: Date): Promise<{ refreshed: boolean; runs: number }> {
  const { runs } = collections(db);
  const docs = demoRuns(now);
  const mine = {
    workflowId: { $in: [...new Set(docs.map((r) => r.workflowId))] }, _id: { $in: docs.map((r) => r._id) },
    $or: [{ workspaceId: DEMO_WORKSPACE_ID }, { workspaceId: { $exists: false } }],
  };
  const fresh = { ...mine, seeded: true, outputText: { $type: "string" }, startedAt: { $gte: new Date(now.getTime() - FRESH_MS), $lte: now } };
  if (await runs.findOne(fresh as never, { projection: { _id: 1 } })) return { refreshed: false, runs: 0 };
  // `runs` is time-series: no updates to startedAt, so delete the seeded ids (stray duplicates too) and insert.
  await runs.bulkWrite([{ deleteMany: { filter: mine as never } }, ...docs.map((document) => ({ insertOne: { document } }))], { ordered: true });
  return { refreshed: true, runs: docs.length };
}
