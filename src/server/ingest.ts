/**
 * POST /api/ingest/n8n: n8n's Error Trigger workflow posts each failed execution here
 * (#88 item 4), in place of a poller, which stays a local script (src/ingest/main.ts).
 * The caller proves itself with the shared secret in `x-mend-webhook-secret`
 * (N8N_WEBHOOK_SECRET); unset, the route is closed. The execution is then read from n8n
 * (or the recorded n8n offline) and stored as a run and a failure, idempotently.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { n8nFromEnv, recordedN8n } from "../ingest/main.ts";
import { ingestN8nFailures, type IngestResult } from "../ingest/service.ts";
import type { Logger } from "./log.ts";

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
}

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 256_000) throw new Error("body too large");
  }
  return JSON.parse(raw || "{}");
}

/** Handles POST /api/ingest/n8n; returns false for every other request. */
export function n8nWebhook(deps: N8nWebhookDeps) {
  const env = deps.env ?? process.env;
  const ingest = deps.ingest ?? (async (workflowId: string) => ingestN8nFailures(n8nFromEnv(env) ?? (await recordedN8n()), deps.db, { workflowId, limit: 10 }));
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (req.method !== "POST" || new URL(req.url ?? "/", "http://mend").pathname !== N8N_WEBHOOK_PATH) return false;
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
    } catch (err) {
      deps.log("error", "n8n ingest failed", { executionId: body.execution.id, workflowId: body.workflow.id, error: (err as Error).stack ?? (err as Error).message });
      send(res, 502, { error: "could not read the execution from n8n" });
    }
    return true;
  };
}
