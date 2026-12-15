/**
 * POST /api/ingest/n8n: n8n's Error Trigger workflow posts each failed execution here
 * (#88 item 4), in place of a poller, which stays a local script (src/ingest/main.ts).
 * The caller proves itself with the shared secret in `x-mend-webhook-secret`
 * (N8N_WEBHOOK_SECRET); unset, the route is closed. The execution is then read from n8n
 * (or the recorded n8n offline) and stored as a run and a failure, idempotently.
 *
 * Signed requests (#637): with `x-mend-signature`, the body is HMAC-checked (src/ingest/webhooks/verify.ts,
 * the scheme docs/integrations/n8n-error-trigger.json signs with). The handler then stores either the
 * Error Trigger's failure or a run report. A successful run that posted a missing value is a silent
 * break, and its vendor change goes to the orchestrator through `onBreak`.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { n8nFromEnv, recordedN8n } from "../ingest/main.ts";
import { ingestN8nFailures, type IngestResult } from "../ingest/service.ts";
import { ingestWebhook } from "../ingest/webhooks/ingest.ts";
import { ingestRunReport, N8nRunReport } from "../ingest/webhooks/silent.ts";
import { mongoNonceStore, SIGNATURE_HEADER, verifyWebhook, type NonceStore } from "../ingest/webhooks/verify.ts";
import type { VendorChange } from "../core/types.ts";
import type { Logger } from "./log.ts";
import { asApiError } from "./errors.ts";

export const N8N_WEBHOOK_PATH = "/api/ingest/n8n";
export const SECRET_HEADER = "x-mend-webhook-secret";

/** The part of n8n's Error Trigger output Mend needs. */
const ErrorTriggerSchema = z.object({
  execution: z.object({ id: z.union([z.string(), z.number()]).transform(String), lastNodeExecuted: z.string().optional() }),
  workflow: z.object({ id: z.string().min(1), name: z.string().optional() }),
});

export interface N8nWebhookDeps {
  db: Db;
  log: Logger;
  env?: NodeJS.ProcessEnv;
  /** Stores the workflow's failed executions; ingestN8nFailures over live or recorded n8n by default. */
  ingest?(workflowId: string): Promise<IngestResult>;
  /** Signed-request nonces; Atlas by default. */
  nonces?: NonceStore;
  /** A silent break's vendor change, for the orchestrator (api.ts queues it like a shipped change); `ingest` feeds the stage timings (#538). */
  onBreak?(change: VendorChange, ingest?: { startedAt: Date; endedAt: Date }, brk?: { failureId: string; fieldPath?: string }): Promise<void>;
  /** Told once per stored failure; the break alert (#372) then runs in the background. Must not throw. */
  onFailure?(failureId: string): void;
}

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(asApiError(status, body))); // errors as { error: code, message } (#858)
}

async function readRaw(req: IncomingMessage): Promise<string> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 256_000) throw new Error("body too large");
  }
  return raw;
}
const readJson = async (req: IncomingMessage): Promise<unknown> => JSON.parse((await readRaw(req)) || "{}");

/** Handles POST /api/ingest/n8n; returns false for every other request. */
export function n8nWebhook(deps: N8nWebhookDeps) {
  const env = deps.env ?? process.env;
  const ingest = deps.ingest ?? (async (workflowId: string) => ingestN8nFailures(n8nFromEnv(env) ?? (await recordedN8n()), deps.db, { workflowId, limit: 10 }));
  let nonces = deps.nonces;
  /** A signed body: an Error Trigger failure, or a run report that may be a silent break. */
  async function signed(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const receivedAt = new Date();
    const rawBody = await readRaw(req).catch(() => "");
    const headers = req.headers as Record<string, string | string[] | undefined>;
    const v = await verifyWebhook({ headers, rawBody, secret: env.N8N_WEBHOOK_SECRET, nonces: (nonces ??= mongoNonceStore(deps.db)) });
    if (!v.ok) return send(res, v.status, { error: v.reason });
    let json: unknown = null;
    try { json = JSON.parse(rawBody); } catch { /* not a run report; ingestWebhook answers 400 */ }
    const report = N8nRunReport.safeParse(json);
    if (!report.success) {
      // Already verified: the inner check must not claim the same nonce twice.
      const r = await ingestWebhook(deps.db, "n8n", { headers, rawBody }, { nonces: { claim: async () => true }, secret: env.N8N_WEBHOOK_SECRET, ...(deps.onFailure && { onFailure: deps.onFailure }) });
      return send(res, r.status, r.body);
    }
    const r = await ingestRunReport(deps.db, report.data);
    const change = r.silentBreak?.change;
    if (change) {
      deps.log("warn", "silent break: a successful run posted a missing value", { runId: r.runId, fields: r.silentBreak!.fields, changeId: change._id });
      const { failureId, fieldPath } = r.silentBreak!;
      await deps.onBreak?.(change, { startedAt: receivedAt, endedAt: new Date() }, { failureId, ...(fieldPath && { fieldPath }) });
    }
    const { change: _c, ...silentBreak } = r.silentBreak ?? {};
    send(res, 202, { ...r, ...(r.silentBreak && { silentBreak: { ...silentBreak, changeId: change?._id } }) });
    if (r.silentBreak) deps.onFailure?.(r.silentBreak.failureId);
  }
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (req.method !== "POST" || new URL(req.url ?? "/", "http://mend").pathname !== N8N_WEBHOOK_PATH) return false;
    if (req.headers[SIGNATURE_HEADER]) return void (await signed(req, res)), true;
    const secret = env.N8N_WEBHOOK_SECRET;
    const given = req.headers[SECRET_HEADER];
    if (!secret || typeof given !== "string" || !sameSecret(given, secret)) {
      send(res, 401, { error: secret ? "bad webhook secret" : "N8N_WEBHOOK_SECRET is not set" });
      return true;
    }
    let body: z.infer<typeof ErrorTriggerSchema>;
    try {
      body = ErrorTriggerSchema.parse(await readJson(req));
    } catch {
      send(res, 400, { error: "expected n8n Error Trigger output: { execution: { id }, workflow: { id } }" });
      return true;
    }
    try {
      const r = await ingest(body.workflow.id);
      deps.log("info", "n8n failure ingested", { executionId: body.execution.id, workflowId: body.workflow.id, newRuns: r.newRuns, failures: r.failures.length });
      send(res, 202, { executionId: body.execution.id, newRuns: r.newRuns, failures: r.failures.map((f) => f._id), unknownWorkflow: r.unknownWorkflow });
      for (const f of r.failures) deps.onFailure?.(f._id);
    } catch (err) {
      deps.log("error", "n8n ingest failed", { executionId: body.execution.id, workflowId: body.workflow.id, error: (err as Error).stack ?? (err as Error).message });
      send(res, 502, { error: "could not read the execution from n8n" });
    }
    return true;
  };
}
