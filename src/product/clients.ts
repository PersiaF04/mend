/** An agency's clients (#149). Engineers add and edit; owners delete (with the client's connections). */
import { z } from "zod";
import { ClientSchema, type Client } from "../core/types.ts";
import type { Ctx, Route } from "../server/routes/product.ts";
import { recordAudit } from "./audit.ts";
import { newId, productCollections } from "./db.ts";
import { HttpError, sendJson } from "./http.ts";

const Fields = z.object({
  name: z.string().trim().min(1).max(80),
  contactEmail: z.email().optional(),
  reportEmail: z.email().optional(),
});
const UpdateBody = Fields.partial().refine((b) => Object.keys(b).length > 0, "nothing to update");

/** The client, if it belongs to the session's workspace; else 404 (never another tenant's). */
export async function clientIn(ctx: Ctx, workspaceId: string, id: string): Promise<Client> {
  const client = await productCollections(ctx.db).clients.findOne({ _id: id, workspaceId });
  if (!client) throw new HttpError(404, "not_found", "no such client");
  return client;
}

export const clientRoutes: Route[] = [
  [
    "GET",
    /^\/api\/clients$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await productCollections(ctx.db).clients.find({ workspaceId: session.ws }).sort({ name: 1 }).limit(500).toArray());
    },
  ],
  [
    "POST",
    /^\/api\/clients$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(Fields);
      const client = ClientSchema.parse({ _id: newId("cl"), workspaceId: session.ws, ...body, createdAt: ctx.now() });
      await productCollections(ctx.db).clients.insertOne(client);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "create", target: { type: "client", id: client._id }, detail: { name: client.name } });
      sendJson(ctx.res, 201, client);
    },
  ],
  [
    "GET",
    /^\/api\/clients\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await clientIn(ctx, session.ws, ctx.params[0] ?? ""));
    },
  ],
  [
    "PATCH",
    /^\/api\/clients\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("engineer");
      const body = await ctx.body(UpdateBody);
      const client = await clientIn(ctx, session.ws, ctx.params[0] ?? "");
      await productCollections(ctx.db).clients.updateOne({ _id: client._id, workspaceId: session.ws }, { $set: body });
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "update", target: { type: "client", id: client._id }, detail: { fields: Object.keys(body) } });
      sendJson(ctx.res, 200, { ...client, ...body });
    },
  ],
  [
    "DELETE",
    /^\/api\/clients\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const client = await clientIn(ctx, session.ws, ctx.params[0] ?? "");
      const { clients, connections } = productCollections(ctx.db);
      await connections.deleteMany({ workspaceId: session.ws, clientId: client._id });
      await clients.deleteOne({ _id: client._id, workspaceId: session.ws });
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "delete", target: { type: "client", id: client._id }, detail: { name: client.name } });
      sendJson(ctx.res, 200, { ok: true });
    },
  ],
];
