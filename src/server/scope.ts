/**
 * Workspace scoping for the demo pipeline reads (#291). A session sees only its own
 * workspace's documents. The demo workspace also owns documents with no `workspaceId`,
 * because today's pipeline writers don't stamp one (the same rule as DEMO_SCOPE in
 * src/demo/reset.ts), so the stage keeps working. `undefined` (a trigger-token script) is unscoped.
 */
import type { Document } from "mongodb";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";

/** A filter on `<prefix>workspaceId`; prefix `fullDocument.` scopes a change stream. */
export function workspaceScope(ws: string | undefined, prefix = ""): Document {
  if (ws === undefined) return {};
  const f = `${prefix}workspaceId`;
  return ws === DEMO_WORKSPACE_ID ? { $or: [{ [f]: ws }, { [f]: { $exists: false } }] } : { [f]: ws };
}

/** workspaceScope(ws, "fullDocument.") applied in memory, for a change shared across workspaces (#780). */
export function inWorkspace(ws: string | undefined, doc: Document | null | undefined): boolean {
  if (ws === undefined) return true;
  const id: unknown = doc?.workspaceId;
  return id === ws || (ws === DEMO_WORKSPACE_ID && id === undefined);
}
