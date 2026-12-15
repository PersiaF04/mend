/**
 * A 3 s in-instance cache of workspace memberships for viewer-level GETs (lane V, #860).
 * Every product read checked membership in its own round trip before its query; a page that
 * polls several endpoints paid it each time. Only found members are cached (a new member is
 * never refused); writes and engineer/owner checks always read Atlas. A role change or removal
 * on this instance forgets the entry at once; on another instance it ages out within TTL_MS.
 */
import type { Member } from "../core/types.ts";

export const TTL_MS = 3_000;
const MAX = 1_000;
const cache = new Map<string, { at: number; member: Member }>();
const key = (ws: string, uid: string) => `${ws}\u0000${uid}`;

export function cachedMember(ws: string, uid: string, now = Date.now()): Member | undefined {
  const hit = cache.get(key(ws, uid));
  return hit && now - hit.at < TTL_MS ? hit.member : undefined;
}

export function rememberMember(member: Member, now = Date.now()): void {
  if (cache.size >= MAX) cache.clear();
  cache.set(key(member.workspaceId, member.userId), { at: now, member });
}

export function forgetMember(ws: string, uid: string): void {
  cache.delete(key(ws, uid));
}
