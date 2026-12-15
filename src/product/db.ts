/** The product layer's collections (#149). Every query on them is scoped by workspaceId. */
import { randomUUID } from "node:crypto";
import { PRODUCT } from "../core/db.ts";
import type { Db } from "mongodb";
import type { AuditEvent, Client, Connection, Invite, Member, Workspace } from "../core/types.ts";

export { PRODUCT, PRODUCT_INDEXES, ensureProductIndexes } from "../core/db.ts";

export function productCollections(db: Db) {
  const c = PRODUCT;
  return {
    workspaces: db.collection<Workspace>(c.workspaces),
    members: db.collection<Member>(c.members),
    invites: db.collection<Invite>(c.invites),
    clients: db.collection<Client>(c.clients),
    connections: db.collection<Connection>(c.connections),
    audit: db.collection<AuditEvent>(c.audit),
  };
}


export const newId = (prefix: string): string => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
