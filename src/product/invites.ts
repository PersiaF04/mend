/**
 * Teammate invites (#149): an owner makes a link carrying a signed token
 * (HMAC with MEND_SESSION_SECRET) naming a stored invite that expires in 7 days
 * and can be accepted once.
 */
import { z } from "zod";
import { RoleSchema, type Invite } from "../core/types.ts";
import type { Route } from "../server/routes/product.ts";
import { sessionSecret, sign, verify } from "../auth/session.ts";
import { recordAudit } from "./audit.ts";
import { newId, productCollections } from "./db.ts";
import { HttpError, sendJson } from "./http.ts";
import { realUser, switchTo } from "./workspaces.ts";

export const INVITE_DAYS = 7;
const CreateBody = z.object({ role: RoleSchema.default("engineer") });
const AcceptBody = z.object({ token: z.string().min(10).max(2000) });
type Token = { inv: string; ws: string; exp: number };

export const inviteRoutes: Route[] = [
  [
    "POST",
    /^\/api\/invites$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const { role } = await ctx.body(CreateBody);
      const expiresAt = new Date(ctx.now().getTime() + INVITE_DAYS * 86_400_000);
      const invite: Invite = { _id: newId("inv"), workspaceId: session.ws, role, createdBy: session.uid, expiresAt };
      await productCollections(ctx.db).invites.insertOne(invite);
      const token = sign({ inv: invite._id, ws: session.ws, exp: Math.floor(expiresAt.getTime() / 1000) }, sessionSecret(ctx.env), "invite");
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "invite", target: { type: "invite", id: invite._id }, detail: { role } });
      sendJson(ctx.res, 201, { invite, token, path: `/join?token=${encodeURIComponent(token)}` });
    },
  ],
  [
    "GET",
    /^\/api\/invites$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const open = { workspaceId: session.ws, acceptedBy: { $exists: false }, expiresAt: { $gt: ctx.now() } };
      sendJson(ctx.res, 200, await productCollections(ctx.db).invites.find(open).sort({ expiresAt: -1 }).limit(100).toArray());
    },
  ],
  [
    "DELETE",
    /^\/api\/invites\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const gone = await productCollections(ctx.db).invites.deleteOne({ _id: ctx.params[0] ?? "", workspaceId: session.ws, acceptedBy: { $exists: false } });
      if (!gone.deletedCount) throw new HttpError(404, "not_found", "no such open invite");
      sendJson(ctx.res, 200, { ok: true });
    },
  ],
  [
    "POST",
    /^\/api\/invites\/accept$/,
    async (ctx) => {
      const s = realUser(ctx);
      const { token } = await ctx.body(AcceptBody);
      const t = verify<Token>(token, sessionSecret(ctx.env), "invite");
      if (!t || typeof t.exp !== "number" || t.exp * 1000 < ctx.now().getTime()) throw new HttpError(400, "invite_invalid", "this invite link is invalid or has expired");
      const { invites, members } = productCollections(ctx.db);
      // Single use: only an unaccepted, unexpired invite for this workspace flips to accepted.
      const invite = await invites.findOneAndUpdate(
        { _id: t.inv, workspaceId: t.ws, acceptedBy: { $exists: false }, expiresAt: { $gt: ctx.now() } },
        { $set: { acceptedBy: s.uid } },
      );
      if (!invite) throw new HttpError(410, "invite_used", "this invite was already used or revoked");
      await members.updateOne(
        { workspaceId: invite.workspaceId, userId: s.uid },
        { $setOnInsert: { _id: newId("m"), workspaceId: invite.workspaceId, userId: s.uid, login: s.login, role: invite.role, joinedAt: ctx.now() } },
        { upsert: true },
      );
      await recordAudit(ctx.db, { workspaceId: invite.workspaceId, actor: s.uid, action: "join", target: { type: "invite", id: invite._id }, detail: { role: invite.role } });
      sendJson(ctx.res, 200, { workspaceId: invite.workspaceId, role: invite.role }, { "set-cookie": switchTo(ctx, s.uid, s.login, invite.workspaceId) });
    },
  ],
];
