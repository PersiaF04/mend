import type { Db } from "mongodb";
import { collections } from "../../core/db.ts";
import type { Platform } from "../../core/types.ts";
import { toFailure } from "../normalise.ts";
import { parseWebhook, webhookRun } from "./normalise.ts";
import { verifyWebhook, type NonceStore } from "./verify.ts";

/** Where each platform's signing secret lives on the deployment (docs/integrations/README.md). */
export const SECRET_ENV = { n8n: "N8N_WEBHOOK_SECRET", make: "MAKE_WEBHOOK_SECRET", zapier: "ZAPIER_WEBHOOK_SECRET" } as const satisfies Record<Platform, string>;

export const secretFor = (platform: Platform, env: Record<string, string | undefined> = process.env) => env[SECRET_ENV[platform]];

export interface WebhookReply {
  status: 202 | 400 | 401 | 503;
  body: { stored: boolean; runId?: string; failureId?: string; duplicate?: boolean; unknownWorkflow?: string; error?: string; issues?: string[] };
}

/**
 * The whole of `POST /api/ingest/<platform>`: verify the signature over the raw body, parse it,
 * find the workflow by its platform id, then store the Run and Failure the same way the poller
 * does (once per execution). An unknown workflow is 202, not an error, so platforms don't retry it.
 */
export async function ingestWebhook(
  db: Db,
  platform: Platform,
  req: { headers: Record<string, string | string[] | undefined>; rawBody: string },
  /** `onFailure`: told once a new failure is stored, e.g. to send the break alert (#372). It must not throw. */
  opts: { nonces: NonceStore; secret?: string | undefined; now?: number; onFailure?(failureId: string): void },
): Promise<WebhookReply> {
  const secret = "secret" in opts ? opts.secret : secretFor(platform);
  const v = await verifyWebhook({ ...req, secret, nonces: opts.nonces, ...(opts.now ? { now: opts.now } : {}) });
  if (!v.ok) return { status: v.status, body: { stored: false, error: v.reason } };
  let json: unknown;
  try {
    json = JSON.parse(req.rawBody);
  } catch {
    return { status: 400, body: { stored: false, error: "body is not JSON" } };
  }
  const parsed = parseWebhook(platform, json);
  if (!parsed.ok) return { status: 400, body: { stored: false, error: "unexpected body", issues: parsed.issues } };
  const { workflows, runs, failures } = collections(db);
  const wf = await workflows.findOne({ platform, externalId: parsed.failure.externalId });
  if (!wf) return { status: 202, body: { stored: false, unknownWorkflow: parsed.failure.externalId } };
  const run = webhookRun(parsed.failure, wf, opts.now ? new Date(opts.now) : new Date());
  // `runs` is time-series: _id isn't unique and upserts are limited, so insert only when absent.
  const duplicate = !!(await runs.findOne({ workflowId: run.workflowId, _id: run._id }, { projection: { _id: 1 } }));
  if (!duplicate) await runs.insertOne(run);
  const failure = toFailure(run, wf)!;
  const { _id, ...fields } = failure;
  await failures.updateOne({ _id }, { $set: fields }, { upsert: true });
  if (!duplicate) opts.onFailure?.(_id);
  return { status: 202, body: { stored: true, runId: run._id, failureId: _id, duplicate } };
}
