/** The data lifecycle API (#374, #375): export a workspace, delete it. */
import type { Route } from "../../server/routes/product.ts";
import { sendJson } from "../http.ts";
import { exportWorkspace } from "./scope.ts";

export const lifecycleRoutes: Route[] = [
  [
    "GET",
    /^\/api\/workspace\/export$/,
    async (ctx) => {
      const { session } = await ctx.auth("viewer");
      const data = await exportWorkspace(ctx.db, session.ws);
      const body = { format: "mend.workspace-export/1", workspaceId: session.ws, exportedAt: ctx.now(), exportedBy: session.uid, collections: data };
      const file = `mend-${session.ws}-${ctx.now().toISOString().slice(0, 10)}.json`;
      sendJson(ctx.res, 200, body, { "content-disposition": `attachment; filename="${file}"` });
    },
  ],
];
