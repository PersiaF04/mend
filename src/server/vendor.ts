/**
 * Mend's demo vendor (#637): a tiny, clearly labelled stand-in for a SaaS API, so the stage can
 * break a real n8n workflow on cue. `GET /api/vendor/renewals` serves renewal records in the
 * current shape; `POST /api/vendor/admin` (header `x-vendor-admin-token`, MEND_VENDOR_ADMIN_TOKEN;
 * closed when unset) switches v1 `customer_name` to v2 `customer.display_name`, the way a
 * Stripe-style rename ships, and records the switch as a VendorChange for impact analysis.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { N8nRest } from "../adapters/n8n.ts";
import { collections, COLLECTIONS } from "../core/db.ts";
import type { VendorChange, Workflow } from "../core/types.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { asApiError } from "./errors.ts";

export const VENDOR = "mend-demo-vendor";
export const ADMIN_HEADER = "x-vendor-admin-token";
const STATE = "demo_vendor";
type Version = "v1" | "v2";

const RENEWALS = [
  { id: "ren_1001", name: "Acme Gym", amount: "$1,200.00", due: "2026-12-31" },
  { id: "ren_1002", name: "Northwind Dental", amount: "$480.00", due: "2027-01-07" },
];

/** One renewal in the vendor's v1 or v2 shape. */
export function renewal(r: (typeof RENEWALS)[number], version: Version) {
  const { name, ...rest } = r;
  return { object: "renewal", ...rest, ...(version === "v1" ? { customer_name: name } : { customer: { display_name: name } }) };
}

/** What the switch to v2 ships: `renewal.customer_name` moved under `renewal.customer`. */
export function liveChange(now = new Date()): VendorChange {
  return {
    _id: "chg-mend-demo-vendor-v2",
    vendor: VENDOR,
    version: "v2",
    title: "Mend demo vendor v2: customer_name moved to customer.display_name",
    removedFieldPaths: ["renewal.customer_name"],
    changedFieldPaths: ["renewal.customer"],
    replacements: [{ from: "renewal.customer_name", to: "renewal.customer.display_name" }],
    sourceUrl: "https://github.com/PersiaF04/mend/blob/main/docs/live-demo.md",
    publishedAt: now,
    memory: "semantic",
  };
}

/** One row of the public changelog at /vendor/changelog. `removed`/`replacement` carry the v2 field
 *  paths the page renders in <code> — the sentence AutoCua reads to learn what replaced what (#949). */
export interface ChangelogEntry {
  version: string;
  status: "scheduled" | "released";
  date: Date | string | null;
  title: string;
  removed?: string;
  replacement?: string;
  note?: string;
  touched?: string[];
}

/** The Billing API changelog, newest first. v2 sits as "scheduled" until the admin switch ships it;
 *  once shipped it carries the registration's publishedAt. Public like /api/vendor/renewals. */
export async function vendorChangelog(db: Db) {
  const v = await vendorVersion(db);
  const reg = await collections(db).vendorChanges.findOne({ _id: "chg-mend-demo-vendor-v2" });
  const entries: ChangelogEntry[] = [
    {
      version: "v2",
      status: v === "v2" ? "released" : "scheduled",
      date: v === "v2" ? (reg?.publishedAt ?? new Date()) : null,
      title: "v2 — customer_name moved under customer",
      removed: "renewal.customer_name",
      replacement: "renewal.customer.display_name",
    },
    {
      version: "v1.1", status: "released", date: "2026-12-01",
      title: "Renewal records gained a due date",
      note: "Each renewal now reports the date its payment falls due.",
      touched: ["renewal.due"],
    },
    {
      version: "v1", status: "released", date: "2026-11-14",
      title: "First release of the renewals API",
      note: "The first public shape of renewal records.",
      touched: ["renewal.customer_name", "renewal.amount"],
    },
  ];
  return { vendor: VENDOR, entries };
}

/** The stage workflow as Mend sees it: its Set node ("Compose alert") reads the vendor's customer_name, amount and due. */
export function liveWorkflow(def: { id: string; name: string; nodes: Array<{ name: string; type: string }> }): Workflow {
  const reads = ["renewal.amount", "renewal.customer_name", "renewal.due"];
  const reader = def.nodes.find((n) => n.type === "n8n-nodes-base.set")?.name;
  return {
    _id: `wf-live-demo-n8n-${def.id}`, workspaceId: DEMO_WORKSPACE_ID, platform: "n8n", externalId: def.id, client: "Acme Gym", name: def.name, version: 1,
    vendors: [VENDOR], fieldPaths: reads,
    nodes: def.nodes.map(({ name, type }) => (name === reader ? { name, type, vendor: VENDOR, fieldPaths: reads } : { name, type, fieldPaths: [] })),
    definition: def,
  };
}

/** The judge's name as the projector shows it (#706): plain text, trimmed, at most 24 characters; blank is none. */
export function breakerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/[\p{C}<>&"'`\\]/gu, "").replace(/\s+/g, " ").trim();
  return [...name].slice(0, 24).join("").trim() || null;
}

const AdminBody = z.object({ version: z.enum(["v1", "v2"]), n8nWorkflowId: z.string().min(1).max(64).optional(), by: z.string().max(200).optional() });

const same = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "x-mend-demo-vendor": "true", "cache-control": "no-store" });
  res.end(JSON.stringify(asApiError(status, body))); // errors as { error: code, message } (#858)
}
async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) if ((raw += chunk).length > 16_000) throw new Error("body too large");
  return JSON.parse(raw || "{}");
}

export async function vendorVersion(db: Db): Promise<Version> {
  return (await db.collection<{ _id: string; version: Version }>(STATE).findOne({ _id: "state" }))?.version ?? "v1";
}

/** Handles /api/vendor/*; returns false for every other request. */
export function vendorRoutes(deps: { db: Db; env?: NodeJS.ProcessEnv }) {
  const env = deps.env ?? process.env;
  const c = collections(deps.db);
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    if (!path.startsWith("/api/vendor/")) return false;
    if (req.method === "GET" && path === "/api/vendor/renewals") {
      const v = await vendorVersion(deps.db);
      send(res, 200, RENEWALS.map((r) => renewal(r, v)));
      return true;
    }
    if (req.method === "GET" && path === "/api/vendor/changelog") {
      send(res, 200, await vendorChangelog(deps.db));
      return true;
    }
    if (path !== "/api/vendor/admin") return send(res, 404, { error: "not found" }), true;
    const token = env.MEND_VENDOR_ADMIN_TOKEN;
    const given = req.headers[ADMIN_HEADER];
    if (!token || typeof given !== "string" || !same(given, token)) return send(res, 401, { error: token ? "bad admin token" : "MEND_VENDOR_ADMIN_TOKEN is not set" }), true;
    if (req.method === "GET") return send(res, 200, { vendor: VENDOR, version: await vendorVersion(deps.db) }), true;
    if (req.method !== "POST") return send(res, 405, { error: "GET or POST" }), true;
    const body = AdminBody.safeParse(await readJson(req).catch(() => null));
    if (!body.success) return send(res, 400, { error: 'expected { "version": "v1" | "v2", "n8nWorkflowId"?: string, "by"?: string }' }), true;
    const { version, n8nWorkflowId } = body.data;
    let brk: { by: string | null; at: string; version: Version } | undefined;
    await deps.db.collection<{ _id: string; version: Version }>(STATE).replaceOne({ _id: "state" }, { version }, { upsert: true });
    const change = liveChange();
    let registered: string | undefined;
    if (version === "v2") {
      // Recorded, not shipped: Mend reacts when n8n posts the first bad alert (POST /api/ingest/n8n).
      await c.vendorChanges.replaceOne({ _id: change._id }, change, { upsert: true });
      // The `break` SSE event (#706): /api/events streams this insert to the projector.
      const at = new Date();
      brk = { by: breakerName(body.data.by), at: at.toISOString(), version };
      await deps.db.collection(COLLECTIONS.stageEvents).insertOne({ _id: `break-${at.getTime()}` as never, kind: "break", workspaceId: DEMO_WORKSPACE_ID, ...brk, at });
    } else {
      // Reset for the next rehearsal: forget the change and its incident.
      await c.vendorChanges.deleteOne({ _id: change._id });
      await deps.db.collection<{ _id: string }>(COLLECTIONS.incidents).deleteOne({ _id: change._id });
      const baseUrl = env.N8N_API_URL ?? env.N8N_URL;
      if (n8nWorkflowId && baseUrl && env.N8N_API_KEY) {
        const wf = liveWorkflow(await new N8nRest({ baseUrl, apiKey: env.N8N_API_KEY }).getWorkflow(n8nWorkflowId));
        await c.workflows.replaceOne({ _id: wf._id }, wf, { upsert: true });
        registered = wf._id;
      }
    }
    send(res, 200, { vendor: VENDOR, version, ...(version === "v2" && { changeId: change._id }), ...(brk && { break: brk }), ...(registered && { registered }) });
    return true;
  };
}
