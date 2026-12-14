/**
 * After an owner removes a member (#378). Their session already stops working, because
 * every request re-reads the member row; this clears what they leave behind: the open
 * invites they created, so a removed member's link can't bring someone in later.
 */
import type { Db } from "mongodb";
import { productCollections } from "../db.ts";

export interface MemberCleanup { invitesRevoked: number }

export async function cleanupRemovedMember(db: Db, workspaceId: string, userId: string): Promise<MemberCleanup> {
  const { invites } = productCollections(db);
  const r = await invites.deleteMany({ workspaceId, createdBy: userId, acceptedBy: { $exists: false } });
  return { invitesRevoked: r.deletedCount };
}
