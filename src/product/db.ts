/** The product layer's collections (#149). Every query on them is scoped by workspaceId. */
import { randomUUID } from "node:crypto";
import type { Db, IndexDescription } from "mongodb";
import type { AuditEvent, Client, Connection, Invite, Member, Workspace } from "../core/types.ts";

export const PRODUCT = {
  workspaces: "workspaces",
  members: "members",
  invites: "invites",
  clients: "clients",
  connections: "connections",
  audit: "audit_events",
  rateLimits: "rate_limits",
} as const;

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

export const PRODUCT_INDEXES: Record<string, IndexDescription[]> = {
  [PRODUCT.workspaces]: [{ key: { slug: 1 }, unique: true }],
  [PRODUCT.members]: [{ key: { workspaceId: 1, userId: 1 }, unique: true }, { key: { userId: 1 } }],
  [PRODUCT.invites]: [{ key: { workspaceId: 1 } }, { key: { workspaceId: 1, expiresAt: -1 } }],
  [PRODUCT.clients]: [{ key: { workspaceId: 1, name: 1 } }],
  [PRODUCT.connections]: [{ key: { workspaceId: 1, clientId: 1 } }],
  [PRODUCT.audit]: [{ key: { workspaceId: 1, at: -1, _id: -1 } }, { key: { workspaceId: 1, action: 1, at: -1, _id: -1 } }],
  [PRODUCT.rateLimits]: [{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
};

const ready = new WeakMap<Db, Promise<void>>();
/** Creates the indexes once per instance (idempotent; safe on every cold start). */
export function ensureProductIndexes(db: Db): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = Promise.all(Object.entries(PRODUCT_INDEXES).map(([name, specs]) => db.collection(name).createIndexes(specs))).then(() => {});
    ready.set(db, p);
  }
  return p;
}

export const newId = (prefix: string): string => `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
