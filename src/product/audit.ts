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

/**
 * For lane 5's approve, apply and reject paths: records the event and never throws,
 * so an audit hiccup can't break an approval on stage. Returns the event id, or null.
 * Pass `workspaceId: approval.workspaceId ?? DEMO_WORKSPACE_ID` (src/product/demo.ts).
 */
export async function tryRecordAudit(db: Db, e: AuditInput): Promise<string | null> {
  try {
    return await recordAudit(db, e);
  } catch (err) {
    console.error(JSON.stringify({ level: "warn", msg: "audit write failed", action: e.action, error: (err as Error).message }));
    return null;
  }
}

type Cursor = { at: string; id: string };
export const encodeCursor = (c: Cursor): string => Buffer.from(JSON.stringify(c)).toString("base64url");
export function decodeCursor(raw: string): Cursor | null {
  try {
    const c = JSON.parse(Buffer.from(raw, "base64url").toString()) as Cursor;
    return typeof c.at === "string" && typeof c.id === "string" && !Number.isNaN(Date.parse(c.at)) ? c : null;
  } catch {
    return null;
  }
}
