/**
 * POST /api/demo/second-break: the flywheel beat. A second client's workflow breaks
 * the same way; Mend stores the failure and GET /api/failures/:id/matches finds the
 * fix that was just approved, from memory, in seconds.
 */
import type { Db } from "mongodb";
import { collections } from "../core/db.ts";
import { OLD_PATH } from "../core/fixtures.ts";
import type { Failure } from "../core/types.ts";
import { BASIL } from "../demo/seed.ts";

export const SECOND_WORKFLOW = "wf-bloom-n8n-plan-invoice-to-xero";

export function secondFailure(now = new Date()): Failure {
  return {
    _id: `f-second-${now.getTime()}`,
    runId: `run-second-${now.getTime()}`,
    workflowId: SECOND_WORKFLOW,
    client: "Bloom Dental",
    platform: "n8n",
    node: "Map invoice to deal",
    kind: "error",
    message: `Stripe ${BASIL.version}: ${OLD_PATH} is undefined on invoice in_demo_0107; the plan id can't be read`,
    fieldPath: OLD_PATH,
    vendor: "stripe",
    changeId: BASIL._id,
    occurredAt: now,
  };
}

export async function secondBreak(db: Db, now = new Date()): Promise<{ failureId: string }> {
  const failure = secondFailure(now);
  await collections(db).failures.insertOne(failure);
  return { failureId: failure._id };
}
