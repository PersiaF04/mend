/** The data lifecycle API (#374, #375): export a workspace, delete it. */
import { clearSession } from "../../auth/session.ts";
import { recordAudit } from "../audit.ts";
import { productCollections } from "../db.ts";
import { DEMO_WORKSPACE_ID } from "../demo.ts";
import { HttpError, sendJson } from "../http.ts";
import type { Route } from "../route.ts";
import { deleteWorkspaceData, exportWorkspace } from "./scope.ts";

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
  [
    "DELETE",
    /^\/api\/workspace$/,
    async (ctx) => {
      const { session } = await ctx.auth("owner");
      if (session.ws === DEMO_WORKSPACE_ID) throw new HttpError(403, "demo_workspace", "the demo workspace can't be deleted");
      const workspace = await productCollections(ctx.db).workspaces.findOne({ _id: session.ws });
      if (!workspace) throw new HttpError(404, "not_found", "no such workspace");
      if (ctx.url.searchParams.get("confirm") !== workspace.name) throw new HttpError(400, "confirm_mismatch", "type the workspace name exactly to confirm");
      const counts = await deleteWorkspaceData(ctx.db, session.ws);
      // The tombstone: who and when, and how much went. No names, no content.
      await recordAudit(ctx.db, { workspaceId: session.ws, actor: session.uid, action: "delete", target: { type: "workspace", id: session.ws }, detail: { counts } }, ctx.now());
      sendJson(ctx.res, 200, { deleted: true, workspaceId: session.ws, counts }, { "set-cookie": clearSession() });
    },
  ],
];
