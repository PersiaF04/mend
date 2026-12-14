import { z } from "zod";
import type { Platform, Run, Workflow } from "../../core/types.ts";
import { runId } from "../normalise.ts";

const text = z.string().min(1).max(10_000);
const ref = z.union([z.string().min(1).max(200), z.number().int().nonnegative()]).transform(String);
const at = z.coerce.date().optional();

/** What n8n's Error Trigger emits, as docs/integrations/n8n-error-trigger.json posts it. */
export const N8nErrorBody = z.object({
  execution: z.object({
    id: ref,
    url: z.string().optional(),
    lastNodeExecuted: z.string().optional(),
    error: z.object({ message: text, node: z.object({ name: z.string() }).partial().optional() }).loose(),
  }).loose(),
  workflow: z.object({ id: ref, name: z.string().optional() }).loose(),
  startedAt: at,
});

/** The body the Make recipe builds from Make's system variables (docs/integrations/make.md). */
export const MakeErrorBody = z.object({
  scenarioId: ref,
  executionId: ref,
  startedAt: at,
  error: z.object({ module: z.string().min(1), message: text }),
  bundle: z.unknown().optional(),
});

/** The body the Zapier recipe sends from Zapier Manager's "New Zap Error" (docs/integrations/zapier.md). */
export const ZapierErrorBody = z.object({
  zapId: ref,
  runId: ref,
  startedAt: at,
  error: z.object({ step: z.string().min(1), message: text }),
  data: z.unknown().optional(),
});

/** One failed execution, platform-neutral, before Mend knows which workflow it belongs to. */
export interface WebhookFailure {
  platform: Platform;
  externalId: string; // the workflow's id on its platform
  executionId: string;
  startedAt?: Date;
  node: string;
  message: string;
  input?: unknown;
}

export type Parsed = { ok: true; failure: WebhookFailure } | { ok: false; issues: string[] };

const issues = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
const opt = <T>(k: string, v: T | undefined) => (v === undefined ? {} : { [k]: v });

/** Validates a webhook body and lifts out the failure; never throws on bad input. */
export function parseWebhook(platform: Platform, body: unknown): Parsed {
  if (platform === "n8n") {
    const r = N8nErrorBody.safeParse(body);
    if (!r.success) return { ok: false, issues: issues(r.error) };
    const { execution: e, workflow: w, startedAt } = r.data;
    const node = e.error.node?.name ?? e.lastNodeExecuted ?? "unknown";
    return { ok: true, failure: { platform, externalId: w.id, executionId: e.id, node, message: e.error.message, ...opt("startedAt", startedAt) } };
  }
  if (platform === "make") {
    const r = MakeErrorBody.safeParse(body);
    if (!r.success) return { ok: false, issues: issues(r.error) };
    const d = r.data;
    return { ok: true, failure: { platform, externalId: d.scenarioId, executionId: d.executionId, node: d.error.module, message: d.error.message, ...opt("startedAt", d.startedAt), ...opt("input", d.bundle) } };
  }
  const r = ZapierErrorBody.safeParse(body);
  if (!r.success) return { ok: false, issues: issues(r.error) };
  const d = r.data;
  return { ok: true, failure: { platform, externalId: d.zapId, executionId: d.runId, node: d.error.step, message: d.error.message, ...opt("startedAt", d.startedAt), ...opt("input", d.data) } };
}

/**
 * The core Run for a webhook failure. Ids match the poller's (`run-<platform>-<executionId>`),
 * so a run that arrives by webhook and by poll is stored once; `toFailure` then applies as usual.
 */
export function webhookRun(f: WebhookFailure, wf: Workflow, received = new Date()): Run {
  return {
    _id: runId(f.platform, f.executionId),
    ...opt("workspaceId", wf.workspaceId),
    workflowId: wf._id,
    client: wf.client,
    platform: f.platform,
    startedAt: f.startedAt ?? received,
    status: "error",
    steps: [{ node: f.node, input: f.input ?? null, output: null, error: f.message }],
    error: { node: f.node, message: f.message },
  };
}
