/** Workspaces and members (#149). Every query is scoped by the session's workspaceId. */
import { MongoServerError } from "mongodb";
import { z } from "zod";
import { CreateWorkspaceRequestSchema, RoleSchema, WorkspaceSchema, type Member } from "../core/types.ts";
import type { Ctx, Route } from "./route.ts";
import { issueSession, requireSession, sessionSecret } from "../auth/session.ts";
import { recordAudit } from "./audit.ts";
import { newId, productCollections } from "./db.ts";
import { cleanupRemovedMember } from "./lifecycle/members.ts";
import { DEMO_USER } from "./demo.ts";
import { forgetMember } from "./member-cache.ts";
import { removeSample, seedSample } from "./sample.ts";
import { HttpError, sendJson } from "./http.ts";

const SwitchBody = z.object({ workspaceId: z.string().min(1) });
const RoleBody = z.object({ role: RoleSchema });

const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "workspace";

/** A signed-in, non-demo user, member of a workspace or not (creating one, accepting an invite). */
export function realUser(ctx: Ctx) {
  const s = requireSession(ctx.req, sessionSecret(ctx.env));
  if (s.uid === DEMO_USER) throw new HttpError(403, "demo_read_only", "sign in with GitHub to create your own workspace");
  return s;
}

/** Re-issues the session cookie pointed at another workspace. */
export const switchTo = (ctx: Ctx, uid: string, login: string, ws: string) => issueSession({ uid, login, ws }, sessionSecret(ctx.env));

async function lastOwnerGuard(ctx: Ctx, target: Member): Promise<void> {
  if (target.role !== "owner") return;
  const owners = await productCollections(ctx.db).members.countDocuments({ workspaceId: target.workspaceId, role: "owner" });
  if (owners <= 1) throw new HttpError(409, "last_owner", "a workspace needs at least one owner");
}

export const workspaceRoutes: Route[] = [
  [
    "POST",
    /^\/api\/workspaces$/,
    async (ctx) => {
      const s = realUser(ctx);
      const body = await ctx.body(CreateWorkspaceRequestSchema);
      const { workspaces, members } = productCollections(ctx.db);
      const ws = WorkspaceSchema.parse({ _id: newId("ws"), name: body.name, slug: body.slug ?? slugify(body.name), createdAt: ctx.now() });
      try {
        await workspaces.insertOne(ws);
      } catch (err) {
        if (err instanceof MongoServerError && err.code === 11000) throw new HttpError(409, "slug_taken", `"${ws.slug}" is taken; pick another`);
        throw err;
      }
      await members.insertOne({ _id: newId("m"), workspaceId: ws._id, userId: s.uid, login: s.login, role: "owner", joinedAt: ctx.now() });
      // Sample data (#855) is a nicety: if seeding fails the workspace still exists, so answer without counts.
      const sample = body.sample
        ? await seedSample(ctx.db, ws._id, ctx.now()).catch((err) => void console.error(JSON.stringify({ level: "warn", msg: "sample seed failed", error: (err as Error).message })))
        : undefined;
      await recordAudit(ctx.db, { workspaceId: ws._id, actor: s.uid, action: "create", target: { type: "workspace", id: ws._id }, ...(sample && { detail: { sample } }) });
      sendJson(ctx.res, 201, { ...ws, ...(sample && { sample }) }, { "set-cookie": switchTo(ctx, s.uid, s.login, ws._id) });
    },
  ],
  [
    "DELETE",
    /^\/api\/workspaces\/sample$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const removed = await removeSample(ctx.db, session.ws);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "delete", target: { type: "workspace", id: session.ws }, detail: { sample: removed } });
      sendJson(ctx.res, 200, { removed });
    },
  ],
  [
    "POST",
    /^\/api\/session\/workspace$/,
    async (ctx) => {
      const s = requireSession(ctx.req, sessionSecret(ctx.env));
      const { workspaceId } = await ctx.body(SwitchBody);
      const m = await productCollections(ctx.db).members.findOne({ workspaceId, userId: s.uid });
      if (!m) throw new HttpError(403, "not_a_member", "you are not a member of that workspace");
      sendJson(ctx.res, 200, { workspaceId }, { "set-cookie": switchTo(ctx, s.uid, s.login, workspaceId) });
    },
  ],
  [
    "GET",
    /^\/api\/members$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      sendJson(ctx.res, 200, await productCollections(ctx.db).members.find({ workspaceId: session.ws }).sort({ joinedAt: 1 }).toArray());
    },
  ],
  [
    "PATCH",
    /^\/api\/members\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const { role } = await ctx.body(RoleBody);
      const { members } = productCollections(ctx.db);
      const target = await members.findOne({ _id: ctx.params[0] ?? "", workspaceId: session.ws });
      if (!target) throw new HttpError(404, "not_found", "no such member");
      if (role !== "owner") await lastOwnerGuard(ctx, target);
      await members.updateOne({ _id: target._id, workspaceId: session.ws }, { $set: { role } });
      forgetMember(session.ws, target.userId);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "update", target: { type: "member", id: target._id }, detail: { role } });
      sendJson(ctx.res, 200, { ...target, role });
    },
  ],
  [
    "DELETE",
    /^\/api\/members\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      const { members } = productCollections(ctx.db);
      const target = await members.findOne({ _id: ctx.params[0] ?? "", workspaceId: session.ws });
      if (!target) throw new HttpError(404, "not_found", "no such member");
      await lastOwnerGuard(ctx, target);
      await members.deleteOne({ _id: target._id, workspaceId: session.ws });
      forgetMember(session.ws, target.userId);
      const cleanup = await cleanupRemovedMember(ctx.db, session.ws, target.userId);
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "delete", target: { type: "member", id: target._id }, detail: { ...cleanup } });
      sendJson(ctx.res, 200, { ok: true });
    },
  ],
];
