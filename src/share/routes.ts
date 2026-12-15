/**
 * Share-link API (#385): create, list and revoke. Viewers may share what they can already
 * read, so the read-only demo workspace can hand a client its report on stage.
 */
import type { Db } from "mongodb";
import { z } from "zod";
import { sessionSecret } from "../auth/session.ts";
import { collections } from "../core/db.ts";
import { clientIn } from "../product/clients.ts";
import { newId } from "../product/db.ts";
import { HttpError, sendJson } from "../product/http.ts";
import type { Ctx, Route } from "../product/route.ts";
import { DEFAULT_TTL, MAX_TTL, MIN_TTL, ShareKindSchema, signShare, type Share } from "./token.ts";

/** The `shares` collection, named once (ADR 1, #294). */
export const SHARES = "shares";
export const shares = (db: Db) => db.collection<Share>(SHARES);

const CreateBody = z.object({
  kind: ShareKindSchema,
  id: z.string().min(1).max(200),
  ttl: z.number().int().min(MIN_TTL).max(MAX_TTL).default(DEFAULT_TTL),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
});

/** 404 unless the proof's workflow belongs to the workspace. */
async function proofIn(ctx: Ctx, workspaceId: string, id: string): Promise<void> {
  const c = collections(ctx.db);
  const proof = await c.proofs.findOne({ _id: id }, { projection: { workflowId: 1 } });
  const wf = proof && (await c.workflows.findOne({ _id: proof.workflowId, workspaceId }, { projection: { _id: 1 } }));
  if (!wf) throw new HttpError(404, "not_found", "no such proof");
}

export const shareUrl = (env: NodeJS.ProcessEnv, token: string) => `${(env.MEND_PUBLIC_URL ?? "").replace(/\/$/, "")}/r/${token}`;

export const shareRoutes: Route[] = [
  [
    "POST",
    /^\/api\/share$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const body = await ctx.body(CreateBody);
      if (body.kind === "report") await clientIn(ctx, session.ws, body.id);
      else await proofIn(ctx, session.ws, body.id);
      const now = ctx.now();
      const share: Share = {
        _id: newId("sh"), workspaceId: session.ws, kind: body.kind, targetId: body.id, ...(body.month ? { month: body.month } : {}),
        createdBy: session.uid, createdAt: now, expiresAt: new Date(now.getTime() + body.ttl * 1000),
      };
      await shares(ctx.db).insertOne(share);
      const token = signShare(share._id, share.expiresAt, sessionSecret(ctx.env));
      sendJson(ctx.res, 201, { share, token, url: shareUrl(ctx.env, token) });
    },
  ],
  [
    "GET",
    /^\/api\/share$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const live = { workspaceId: session.ws, revokedAt: { $exists: false }, expiresAt: { $gt: ctx.now() } };
      sendJson(ctx.res, 200, await shares(ctx.db).find(live).sort({ createdAt: -1 }).limit(100).toArray());
    },
  ],
  [
    "DELETE",
    /^\/api\/share\/([\w-]+)$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const r = await shares(ctx.db).updateOne({ _id: ctx.params[0] ?? "", workspaceId: session.ws, revokedAt: { $exists: false } }, { $set: { revokedAt: ctx.now() } });
      if (!r.matchedCount) throw new HttpError(404, "not_found", "no such live share link");
      sendJson(ctx.res, 200, { ok: true });
    },
  ],
];
