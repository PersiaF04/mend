/**
 * The deprecation calendar (#285): devin-3's vendor records (src/vendors) and dated
 * deadlines still to come, each with the workspace's workflows it can break, per client.
 */
import { collections } from "../core/db.ts";
import { UpcomingVendorChangeSchema, type UpcomingVendorChange, type Workflow } from "../core/types.ts";
import { DEADLINES, daysUntil, type Deadline } from "../vendors/deadlines.ts";
import { allChanges } from "../vendors/registry.ts";
import type { VendorChangeRecord } from "../vendors/types.ts";
import type { Route } from "../server/routes/product.ts";
import { sendJson } from "./http.ts";
import "../vendors/records/airtable-api.ts";
import "../vendors/records/google-sheets-v3.ts";
import "../vendors/records/hubspot-2027.ts";
import "../vendors/records/hubspot-pipelines-v1.ts";
import "../vendors/records/meta-graph-versions.ts";
import "../vendors/records/microsoft-graph.ts";
import "../vendors/records/notion-api.ts";
import "../vendors/records/openai-assistants.ts";
import "../vendors/records/salesforce-api.ts";
import "../vendors/records/shopify-rest-graphql.ts";
import "../vendors/records/slack-legacy.ts";
import "../vendors/records/stripe-basil.ts";

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const titleOf = (d: Deadline) => `${d.vendor}: ${d.changeId.replace(new RegExp(`^${key(d.vendor)}-`), "").replaceAll("-", " ")}`;

/** A workflow is affected when it talks to the vendor, or its name says it writes to it ("Invoice to HubSpot deal"). */
export function affects(vendor: string, w: Pick<Workflow, "vendors" | "name">): boolean {
  const v = key(vendor);
  return w.vendors.some((x) => key(x) === v) || key(w.name).includes(v);
}

export function calendar(now: Date, workflows: Workflow[], withinDays = 365, records: VendorChangeRecord[] = allChanges(), deadlines: readonly Deadline[] = DEADLINES): UpcomingVendorChange[] {
  const entries = [
    ...records.map((r) => ({ changeId: r.id, vendor: r.vendor, title: r.title, effectiveAt: r.effectiveAt.slice(0, 10), precision: "day" as const, sourceUrl: r.changelogUrl })),
    ...deadlines.map((d) => ({ changeId: d.changeId, vendor: d.vendor, title: titleOf(d), effectiveAt: d.deadline, precision: d.precision ?? ("day" as const), sourceUrl: d.source })),
  ];
  const seen = new Set<string>();
  return entries
    .map((e) => ({ ...e, daysLeft: daysUntil(e.effectiveAt, now) }))
    .filter((e) => e.daysLeft >= 0 && e.daysLeft <= withinDays && !seen.has(`${key(e.vendor)}@${e.effectiveAt}`) && seen.add(`${key(e.vendor)}@${e.effectiveAt}`))
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt) || a.vendor.localeCompare(b.vendor))
    .map((e) => {
      const hit = workflows.filter((w) => affects(e.vendor, w));
      const clients = [...new Set(hit.map((w) => w.client))].sort().map((client) => ({
        client, workflows: hit.filter((w) => w.client === client).map((w) => ({ _id: w._id, name: w.name, platform: w.platform })),
      }));
      return UpcomingVendorChangeSchema.parse({ ...e, affectedWorkflows: hit.length, clients });
    });
}

export const upcomingRoutes: Route[] = [
  [
    "GET",
    /^\/api\/vendors\/upcoming$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const days = Math.min(Math.max(Number(ctx.url.searchParams.get("days")) || 365, 1), 1100);
      const wfs = await collections(ctx.db).workflows.find({ workspaceId: session.ws }, { projection: { definition: 0, nodes: 0 } }).toArray();
      sendJson(ctx.res, 200, calendar(ctx.now(), wfs as Workflow[], days));
    },
  ],
];
