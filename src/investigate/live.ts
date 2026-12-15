/**
 * #951: on a live silent break, AutoCua reads the vendor changelog through the worker (#950).
 * The Investigation goes to `investigations` with its failureId, and a `stage_events` doc
 * (kind "investigated") lets the projector's SSE show it live. With the worker unset, failing
 * or timing out, Mend stores the change's recorded answer instead, with via "recorded".
 */
import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";
import type { Investigation, VendorChange } from "../core/types.ts";
import { investigateRemote, RemoteInvestigationError, type RemoteOptions } from "./remote.ts";

type Log = (level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) => void;

export interface LiveBreak {
  failureId: string;
  fieldPath: string;
  change?: VendorChange;
}

export const investigationQuestion = (fieldPath: string, vendor = "vendor's") => `What replaced \`${fieldPath}\` in the ${vendor} API?`;

/** The changelog AutoCua reads: VENDOR_CHANGELOG_URL, else Mend's own demo vendor page (#949). */
export function changelogUrl(env: Record<string, string | undefined>): string | undefined {
  const base = env.MEND_PUBLIC_URL?.trim().replace(/\/+$/, "");
  return env.VENDOR_CHANGELOG_URL?.trim() || (base ? `${base}/vendor/changelog` : undefined);
}

/** The recorded answer: what the vendor change itself says replaced the field. */
export function recordedInvestigation(brk: LiveBreak, question: string, url?: string): Investigation | undefined {
  const to = brk.change?.replacements?.find((r) => r.from === brk.fieldPath)?.to;
  const sourceUrl = url ?? brk.change?.sourceUrl;
  if (!to || !sourceUrl) return undefined;
  return {
    _id: `inv-${randomUUID()}`, failureId: brk.failureId, question, answer: `\`${brk.fieldPath}\` was replaced by \`${to}\`.`,
    replacementFieldPath: to, sourceUrl, via: "recorded", foundAt: new Date(),
  };
}

/** Runs one investigation and stores it; never throws, so it can run detached after the 202. */
export async function investigateBreak(db: Db, brk: LiveBreak, deps: { env?: Record<string, string | undefined>; fetch?: RemoteOptions["fetch"]; log: Log }): Promise<Investigation | undefined> {
  const env = deps.env ?? process.env;
  const question = investigationQuestion(brk.fieldPath, brk.change?.vendor);
  const url = changelogUrl(env);
  let found: Investigation | undefined;
  try {
    if (!url) throw new RemoteInvestigationError("unset", "VENDOR_CHANGELOG_URL or MEND_PUBLIC_URL is not set");
    found = await investigateRemote({ task: question, url, fieldPath: brk.fieldPath, failureId: brk.failureId }, { env, ...(deps.fetch && { fetch: deps.fetch }) });
  } catch (err) {
    const reason = err instanceof RemoteInvestigationError ? err.reason : "error";
    deps.log("warn", "autocua fallback: storing the recorded answer", { failureId: brk.failureId, reason, error: (err as Error).message });
    found = recordedInvestigation(brk, question, url);
  }
  if (!found) return void deps.log("warn", "autocua: no recorded answer for this break", { failureId: brk.failureId }), undefined;
  try {
    // Owned like its failure, so the caller's workspace scope finds it on /api/stage/status.
    const failure = await db.collection<{ _id: string; workspaceId?: string }>(COLLECTIONS.failures).findOne({ _id: brk.failureId }, { projection: { workspaceId: 1 } });
    const doc: Investigation = { ...found, ...(failure?.workspaceId && { workspaceId: failure.workspaceId }) };
    await db.collection<Investigation>(COLLECTIONS.investigations).insertOne(doc);
    await db.collection<{ _id: string } & Record<string, unknown>>(COLLECTIONS.stageEvents).insertOne({
      _id: `investigated-${brk.failureId}-${doc.foundAt.getTime()}`, kind: "investigated", ...(doc.workspaceId && { workspaceId: doc.workspaceId }),
      failureId: brk.failureId, investigationId: doc._id, via: doc.via, at: doc.foundAt,
    });
    return doc;
  } catch (err) {
    deps.log("error", "autocua: could not store the investigation", { failureId: brk.failureId, error: (err as Error).message });
    return undefined;
  }
}
