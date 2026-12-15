/**
 * Silent breaks (#637): a run that succeeds but posts "Renewal due: undefined". Every reported run is stored
 * as replay history. One whose output leaks a missing value becomes a `silent-wrong-data` failure,
 * tied to the newest change from the workflow's vendors.
 */
import type { Db } from "mongodb";
import { z } from "zod";
import { collections } from "../../core/db.ts";
import type { Failure, Run, VendorChange } from "../../core/types.ts";
import { missingFieldPath, runId } from "../normalise.ts";

const ref = z.union([z.string().min(1).max(200), z.number().int().nonnegative()]).transform(String);

/** What the live demo's "Report run to Mend" step posts (fixtures/live-demo/). */
export const N8nRunReport = z.object({
  execution: z.object({ id: ref, status: z.literal("success") }).loose(),
  workflow: z.object({ id: ref, name: z.string().optional() }).loose(),
  node: z.string().min(1).max(200),
  items: z.array(z.object({ input: z.unknown(), output: z.record(z.string(), z.unknown()) })).min(1).max(100),
  startedAt: z.coerce.date().optional(),
});
export type N8nRunReport = z.infer<typeof N8nRunReport>;

/** A value that is missing, or text built from one ("Renewal due: undefined"), as the proof judges it (#487). */
const LEAKED = /(?:^|[^\w$])(?:undefined|null|NaN)(?![\w$])/;
export const leaked = (v: unknown) => v === null || v === undefined || (typeof v === "number" && Number.isNaN(v)) || (typeof v === "string" && LEAKED.test(v));

const garbledFields = (output: Record<string, unknown>) => Object.keys(output).filter((k) => leaked(output[k]));

interface RunReportReply {
  stored: boolean;
  runId?: string;
  unknownWorkflow?: string;
  silentBreak?: { failureId: string; fields: string[]; fieldPath?: string; change?: VendorChange };
}

/** Stores the reported run (once per execution) and, when its output is garbled, the silent failure. */
export async function ingestRunReport(db: Db, report: N8nRunReport, now = new Date()): Promise<RunReportReply> {
  const c = collections(db);
  const wf = await c.workflows.findOne({ platform: "n8n", externalId: report.workflow.id });
  if (!wf) return { stored: false, unknownWorkflow: report.workflow.id };
  const fields = [...new Set(report.items.flatMap((i) => garbledFields(i.output)))];
  const inputs = report.items.map((i) => i.input);
  const owner = wf.workspaceId ? { workspaceId: wf.workspaceId } : {};
  const run: Run = {
    _id: runId("n8n", report.execution.id), ...owner, workflowId: wf._id, client: wf.client, platform: "n8n", startedAt: report.startedAt ?? now,
    status: "success", steps: [{ node: report.node, input: inputs, output: report.items.map((i) => i.output) }],
  };
  // `runs` is time-series: _id isn't unique and upserts are limited, so insert only when absent.
  if (!(await c.runs.findOne({ workflowId: run.workflowId, _id: run._id }, { projection: { _id: 1 } }))) await c.runs.insertOne(run);
  if (!fields.length) return { stored: true, runId: run._id };

  const fieldPath = missingFieldPath(wf.fieldPaths, inputs);
  const change = (await c.vendorChanges.find({ vendor: { $in: wf.vendors }, ...(fieldPath && { removedFieldPaths: fieldPath }) }).sort({ publishedAt: -1 }).limit(1).next()) ?? undefined;
  const shown = fields.map((f) => `${f} = ${JSON.stringify(report.items.find((i) => leaked(i.output[f]))?.output[f] ?? null)}`).join(", ");
  const failure: Failure = {
    _id: run._id.replace(/^run-/, "failure-"), ...owner, runId: run._id, workflowId: wf._id, client: wf.client, platform: "n8n", node: report.node, kind: "silent-wrong-data",
    message: `The run succeeded but posted a missing value: ${shown}${fieldPath ? ` (${fieldPath} is gone from the vendor's data)` : ""}`,
    ...(fieldPath && { fieldPath }), ...(wf.vendors[0] && { vendor: wf.vendors[0] }), ...(change && { changeId: change._id }), occurredAt: run.startedAt, memory: "episodic",
  };
  const { _id, ...rest } = failure;
  await c.failures.updateOne({ _id }, { $set: rest }, { upsert: true });
  return { stored: true, runId: run._id, silentBreak: { failureId: _id, fields, ...(fieldPath && { fieldPath }), ...(change && { change }) } };
}
