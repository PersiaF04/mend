/**
 * Platform connections (#149): a client's n8n, Make or Zapier account. The API key
 * is sealed with the envelope (bound to the connection id) and never returned;
 * only `secretLast4` is. "Test connection" calls the platform and stores the status.
 */
import { z } from "zod";
import { ConnectionSchema, PlatformSchema, type Connection, type ConnectionView } from "../core/types.ts";
import type { Ctx, Route } from "../server/routes/product.ts";
import { keyringFromEnv, last4, open, seal, type Keyring } from "../crypto/envelope.ts";
import { recordAudit } from "./audit.ts";
import { clientIn } from "./clients.ts";
import { newId, productCollections } from "./db.ts";
import { HttpError, sendJson } from "./http.ts";
import { isPublicUrl } from "./ssrf.ts";

/** https only, and no loopback or private-range literals: Mend's server makes the request. */
const PublicUrl = z.url({ protocol: /^https$/ }).refine((u) => {
  const host = new URL(u).hostname.replace(/^\[|\]$/g, "");
  return !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|::1$|f[cd]|fe80)/i.test(host);
}, "use the platform's public https URL");
const CreateBody = z.object({ clientId: z.string().min(1), platform: PlatformSchema, baseUrl: PublicUrl, apiKey: z.string().min(8).max(4096) });
const UpdateBody = z.object({ baseUrl: PublicUrl.optional(), apiKey: z.string().min(8).max(4096).optional() });

function keyring(env: NodeJS.ProcessEnv): Keyring {
  try {
    return keyringFromEnv(env);
  } catch {
    throw new HttpError(503, "encryption_not_configured", "MEND_ENCRYPTION_KEY must be set to store platform keys");
  }
}

export const view = ({ secret: _sealed, ...rest }: Connection): ConnectionView => rest;

async function connectionIn(ctx: Ctx, workspaceId: string): Promise<Connection> {
  const c = await productCollections(ctx.db).connections.findOne({ _id: ctx.params[0] ?? "", workspaceId });
  if (!c) throw new HttpError(404, "not_found", "no such connection");
  return c;
}

/** Calls the platform with the key; returns the status to store. Never echoes the platform's body. */
export async function probe(ctx: Ctx, c: Connection, apiKey: string): Promise<Pick<Connection, "status" | "statusDetail">> {
  const base = c.baseUrl.replace(/\/+$/, "");
  const req: { url: string; headers: Record<string, string> } | null =
    c.platform === "n8n" ? { url: `${base}/api/v1/workflows?limit=1`, headers: { "X-N8N-API-KEY": apiKey } }
    : c.platform === "make" ? { url: `${base}/api/v2/users/me`, headers: { authorization: `Token ${apiKey}` } }
    : null;
  if (!req) return { status: "untested", statusDetail: "Zapier accounts can't be tested from Mend yet" };
  if (!(await isPublicUrl(req.url, ctx.resolve))) return { status: "error", statusDetail: "that URL isn't a public address Mend can call" };
  try {
    const r = await ctx.fetch(req.url, { headers: { accept: "application/json", ...req.headers }, redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (r.ok) return { status: "connected" };
    return { status: "error", statusDetail: r.status === 401 || r.status === 403 ? "the API key was rejected" : `the platform answered ${r.status}` };
  } catch {
    return { status: "error", statusDetail: "couldn't reach the platform at that URL" };
  }
}

export const connectionRoutes: Route[] = [
  [
    "GET",
    /^\/api\/connections$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const clientId = ctx.url.searchParams.get("clientId");
      const rows = await productCollections(ctx.db).connections.find({ workspaceId: session.ws, ...(clientId ? { clientId } : {}) }, { projection: { secret: 0 } }).limit(500).toArray();
      sendJson(ctx.res, 200, rows);
    },
  ],
  [
    "POST",
    /^\/api\/connections$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(CreateBody);
      await clientIn(ctx, session.ws, body.clientId);
      const _id = newId("conn");
      const c = ConnectionSchema.parse({ _id, workspaceId: session.ws, clientId: body.clientId, platform: body.platform, baseUrl: body.baseUrl, secret: seal(body.apiKey, keyring(ctx.env), _id), secretLast4: last4(body.apiKey), createdAt: ctx.now() });
      await productCollections(ctx.db).connections.insertOne(c);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "connect", target: { type: "connection", id: _id }, detail: { platform: c.platform, clientId: c.clientId } });
      sendJson(ctx.res, 201, view(c));
    },
  ],
  [
    "PATCH",
    /^\/api\/connections\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(UpdateBody);
      const c = await connectionIn(ctx, session.ws);
      const { statusDetail: _old, ...rest } = c;
      const next: Connection = { ...rest, ...(body.baseUrl ? { baseUrl: body.baseUrl } : {}), status: "untested" };
      if (body.apiKey) Object.assign(next, { secret: seal(body.apiKey, keyring(ctx.env), c._id), secretLast4: last4(body.apiKey) });
      await productCollections(ctx.db).connections.replaceOne({ _id: c._id, workspaceId: session.ws }, next);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "update", target: { type: "connection", id: c._id }, detail: { fields: Object.keys(body) } });
      sendJson(ctx.res, 200, view(next));
    },
  ],
  [
    "DELETE",
    /^\/api\/connections\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const c = await connectionIn(ctx, session.ws);
      await productCollections(ctx.db).connections.deleteOne({ _id: c._id, workspaceId: session.ws });
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "disconnect", target: { type: "connection", id: c._id }, detail: { platform: c.platform } });
      sendJson(ctx.res, 200, { ok: true });
    },
  ],
  [
    "POST",
    /^\/api\/connections\/([\w-]+)\/test$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const c = await connectionIn(ctx, session.ws);
      const result = await probe(ctx, c, open(c.secret, keyring(ctx.env), c._id));
      const { statusDetail: _old, ...rest } = c;
      const next: Connection = { ...rest, ...result, testedAt: ctx.now() };
      await productCollections(ctx.db).connections.replaceOne({ _id: c._id, workspaceId: session.ws }, next);
      sendJson(ctx.res, 200, view(next));
    },
  ],
];
