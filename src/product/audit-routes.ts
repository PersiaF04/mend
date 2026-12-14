/** GET /api/audit (#149): the workspace's activity, newest first, with cursor pagination. */
import { z } from "zod";
import { AuditActionSchema } from "../core/types.ts";
import type { Route } from "../server/routes/product.ts";
import { decodeCursor, encodeCursor } from "./audit.ts";
import { productCollections } from "./db.ts";
import { HttpError, sendJson } from "./http.ts";

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(500).optional(),
  action: AuditActionSchema.optional(),
});

export const auditRoutes: Route[] = [
  [
    "GET",
    /^\/api\/audit$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const q = Query.safeParse(Object.fromEntries(ctx.url.searchParams));
      if (!q.success) throw new HttpError(400, "invalid_query", z.prettifyError(q.error));
      const { limit, cursor, action } = q.data;
      const after = cursor ? decodeCursor(cursor) : null;
      if (cursor && !after) throw new HttpError(400, "invalid_cursor", "bad cursor");
      const at = after ? new Date(after.at) : null;
      const filter = {
        workspaceId: session.ws,
        ...(action ? { action } : {}),
        ...(at && after ? { $or: [{ at: { $lt: at } }, { at, _id: { $lt: after.id } }] } : {}),
      };
      const rows = await productCollections(ctx.db).audit.find(filter).sort({ at: -1, _id: -1 }).limit(limit + 1).toArray();
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      sendJson(ctx.res, 200, { events: page, nextCursor: rows.length > limit && last ? encodeCursor({ at: last.at.toISOString(), id: last._id }) : null });
    },
  ],
];
