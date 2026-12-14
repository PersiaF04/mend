/**
 * The audit log (#149): append-only. `recordAudit` is the one writer; nothing
 * updates or deletes `audit_events`. Lane 5 (src/approve) calls it on approve,
 * apply and reject.
 */
import type { Db } from "mongodb";
import { AuditEventSchema, type AuditAction } from "../core/types.ts";
import { newId, productCollections } from "./db.ts";

export interface AuditInput {
  workspaceId: string;
  actor: string; // a userId, "slack:<user>" or "system"
  action: AuditAction;
  target: { type: string; id: string };
  detail?: Record<string, unknown>;
}

export async function recordAudit(db: Db, e: AuditInput, at = new Date()): Promise<string> {
  const doc = AuditEventSchema.parse({ _id: newId("ev"), ...e, at });
  await productCollections(db).audit.insertOne(doc);
  return doc._id;
}
