/**
 * The onboarding scan API (#357), mounted in the product router:
 * - `POST /api/scan {connectionId}` starts (or joins) the connection's scan: 202 with its id.
 * - `GET /api/scan/:id` reads it; `GET /api/scan/:id/events` streams its stages (SSE).
 * The scan itself runs after the response (waitUntil) and writes progress to Atlas.
 */
import { z } from "zod";
import { requireRole } from "../auth/session.ts";
import { keyringFromEnv, open } from "../crypto/envelope.ts";
import { productCollections } from "../product/db.ts";
import { HttpError, sendJson } from "../product/http.ts";
import type { Ctx, Route } from "../server/routes/product.ts";
import { runScan } from "./run.ts";
import { isSampleConnection, sourceFor } from "./sources.ts";
import { lastEventId, streamScan } from "./sse.ts";
import { claimScan, getScan, mongoScanRepo, waitUntil } from "./store.ts";
import type { Scan } from "./types.ts";

const Body = z.object({ connectionId: z.string().min(1).max(200) });

/** What POST and GET answer: the scan without its internal stage log. */
export const scanView = ({ stages: _stages, ...scan }: Scan) => ({ ...scan, events: `/api/scan/${scan._id}/events` });

function apiKeyOf(ctx: Ctx, secret: Parameters<typeof open>[0], id: string): string {
  try {
    return open(secret, keyringFromEnv(ctx.env), id);
  } catch {
    throw new HttpError(503, "encryption_not_configured", "MEND_ENCRYPTION_KEY must be set to scan a live connection");
  }
}

async function mustGet(ctx: Ctx, ws: string): Promise<Scan> {
  const scan = await getScan(ctx.db, ws, ctx.params[0] ?? "");
  if (!scan) throw new HttpError(404, "not_found", "no such scan");
  return scan;
}

export const scanRoutes: Route[] = [
  [
    "POST",
    /^\/api\/scan$/,
    async (ctx) => {
      // Viewers (the demo user too) may scan sample data; a live account needs an engineer.
      const { session, member } = await ctx.auth("viewer");
      const { connectionId } = await ctx.body(Body);
      const { connections, clients } = productCollections(ctx.db);
      const c = await connections.findOne({ _id: connectionId, workspaceId: session.ws });
      if (!c) throw new HttpError(404, "not_found", "no such connection");
      const sample = isSampleConnection(c);
      if (!sample) requireRole(member.role, "engineer");
      const client = await clients.findOne({ _id: c.clientId, workspaceId: session.ws });
      const source = sourceFor(c, client?.name ?? "", { apiKey: sample ? "" : apiKeyOf(ctx, c.secret, c._id), fetch: ctx.fetch });
      const { scan, started } = await claimScan(ctx.db, { workspaceId: session.ws, connectionId: c._id, clientId: c.clientId, platform: c.platform, source: source.kind }, ctx.now());
      if (started) waitUntil(runScan(scan._id, session.ws, source, mongoScanRepo(ctx.db, session.ws, ctx.now), ctx.now));
      sendJson(ctx.res, 202, { ...scanView(scan), started });
    },
  ],
  [
    "GET",
    /^\/api\/scan\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, scanView(await mustGet(ctx, session.ws)));
    },
  ],
  [
    "GET",
    /^\/api\/scan\/([\w-]+)\/events$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const scan = await mustGet(ctx, session.ws);
      await streamScan(ctx.res, () => getScan(ctx.db, session.ws, scan._id), { after: lastEventId(ctx.req.headers["last-event-id"]) });
    },
  ],
];
