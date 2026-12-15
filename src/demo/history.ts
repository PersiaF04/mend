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

/** The text a run posted, from its mapped fields ({ invoiceId, subscriptionId, amount }). */
export function postedText(workflow: string, run: Pick<Run, "client" | "steps">): string {
  const out = (run.steps.at(-1)?.output ?? {}) as { invoiceId?: string; subscriptionId?: string | null; amount?: number };
  const p: Posted = { client: run.client, invoiceId: String(out.invoiceId), amount: money(Number(out.amount)), oneOff: out.subscriptionId == null };
  return (MESSAGES[workflow] ?? ((x: Posted) => `${workflow}: ${x.client} · ${x.amount}`))(p);
}

/** The recorded runs, shifted so the newest is NEWEST_AGE_MS old, tagged as the demo's example data. */
export function demoRuns(now: Date): Run[] {
  const f = generateFixtures();
  const names = new Map(f.workflows.map((w) => [w._id, w.name]));
  const newest = Math.max(...f.runs.map((r) => r.startedAt.getTime()));
  const shift = now.getTime() - NEWEST_AGE_MS - newest;
  return f.runs.map((r) => ({
    ...r, workspaceId: DEMO_WORKSPACE_ID, startedAt: new Date(r.startedAt.getTime() + shift),
    outputText: postedText(names.get(r.workflowId) ?? r.workflowId, r), seeded: true,
  }));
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
