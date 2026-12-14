/** The seeded demo workspace that "Try the demo workspace" signs into (#149). */
import type { Db } from "mongodb";
import type { Workspace } from "../core/types.ts";
import { productCollections } from "./db.ts";

export const DEMO_WORKSPACE_ID = "ws-northlight";
export const DEMO_USER = "demo";

/** Idempotent: the Northlight Automation workspace and its demo member. */
export async function ensureDemoWorkspace(db: Db, now = new Date()): Promise<Workspace> {
  const { workspaces, members } = productCollections(db);
  const ws: Workspace = { _id: DEMO_WORKSPACE_ID, name: "Northlight Automation", slug: "northlight", plan: "demo", demo: true, createdAt: now };
  await workspaces.updateOne({ _id: ws._id }, { $setOnInsert: ws }, { upsert: true });
  await members.updateOne(
    { workspaceId: ws._id, userId: DEMO_USER },
    { $setOnInsert: { _id: "m-northlight-demo", workspaceId: ws._id, userId: DEMO_USER, login: "demo", name: "Demo user", role: "engineer", joinedAt: now } },
    { upsert: true },
  );
  return ws;
}
