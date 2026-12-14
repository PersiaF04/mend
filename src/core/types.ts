/**
 * Mend's shared contract. Every lane codes against these types.
 * Change them only through a PR to this file, reviewed by Claude.
 *
 * Each `XSchema` validates a document (`XSchema.parse(doc)` throws on a bad one);
 * each `X` type is the parsed shape. Ids are plain strings (fixture ids are
 * readable, e.g. "wf-acme-n8n-send-invoice"). Dates accept ISO strings and parse to Date.
 * Field paths are dotted vendor-payload paths, e.g. "invoice.subscription".
 */
import { z } from "zod";

const id = z.string().min(1);
const when = z.coerce.date();

export const PlatformSchema = z.enum(["n8n", "make", "zapier"]);
export type Platform = z.infer<typeof PlatformSchema>;

/** One step of a workflow, with the vendor fields it reads. */
export const WorkflowNodeSchema = z.object({
  name: z.string(), // unique within the workflow; runs, impacts and patches refer to it
  type: z.string(), // platform node type, e.g. "n8n-nodes-base.stripeTrigger"
  vendor: z.string().optional(), // e.g. "stripe"
  fieldPaths: z.array(z.string()).default([]),
});
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;

export const WorkflowSchema = z.object({
  _id: id,
  platform: PlatformSchema,
  externalId: z.string(), // the workflow's id on its platform
  client: z.string(), // e.g. "Acme Gym"
  name: z.string(),
  version: z.number().int().nonnegative(),
  vendors: z.array(z.string()), // vendors any node talks to
  fieldPaths: z.array(z.string()), // union of node field paths, for indexed impact lookups
  nodes: z.array(WorkflowNodeSchema),
  definition: z.unknown().optional(), // raw platform JSON (n8n workflow JSON), patched by fixes
});
export type Workflow = z.infer<typeof WorkflowSchema>;

export const RunStepSchema = z.object({
  node: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  error: z.string().optional(),
});
export type RunStep = z.infer<typeof RunStepSchema>;

/** A recorded execution. `runs` is a time-series collection on `startedAt`, meta `workflowId`. */
export const RunSchema = z.object({
  _id: id,
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  startedAt: when,
  status: z.enum(["success", "error"]),
  vendorApiVersion: z.string().optional(), // e.g. "2025-02-24.acacia"
  steps: z.array(RunStepSchema),
  error: z.object({ node: z.string(), message: z.string() }).optional(),
});
export type Run = z.infer<typeof RunSchema>;

/** A vendor API change, e.g. Stripe 2025-03-31.basil removing invoice.subscription. */
export const VendorChangeSchema = z.object({
  _id: id,
  vendor: z.string(),
  version: z.string(),
  title: z.string(),
  removedFieldPaths: z.array(z.string()),
  changedFieldPaths: z.array(z.string()),
  /** Where a removed path's data now lives, e.g. { from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }. */
  replacements: z.array(z.object({ from: z.string(), to: z.string(), note: z.string().optional() })).default([]),
  sourceUrl: z.url(),
  publishedAt: when,
});
export type VendorChange = z.infer<typeof VendorChangeSchema>;

/** One affected (workflow, node, field path) for a change. Written before anything fails. */
export const ImpactSchema = z.object({
  _id: id,
  changeId: id,
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  node: z.string(),
  fieldPath: z.string(),
  /** high: a raw HTTP/webhook node reads a removed field; medium: removed via a native node, or changed via HTTP; low: changed via a native node. */
  severity: z.enum(["high", "medium", "low"]).default("medium"),
  detectedAt: when,
});
export type Impact = z.infer<typeof ImpactSchema>;

/** A failed (or silently wrong) run, as Mend understands it. */
export const FailureSchema = z.object({
  _id: id,
  runId: id,
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  node: z.string(),
  kind: z.enum(["error", "silent-wrong-data"]),
  message: z.string(), // the platform's error text, verbatim
  fieldPath: z.string().optional(),
  vendor: z.string().optional(),
  changeId: id.optional(),
  occurredAt: when,
  embedding: z.array(z.number()).optional(), // 1024-dim voyage-3.5
});
export type Failure = z.infer<typeof FailureSchema>;

/** What the browser agent (AutoCua) found, with where it found it. */
export const InvestigationSchema = z.object({
  _id: id,
  failureId: id.optional(),
  question: z.string(),
  answer: z.string(),
  replacementFieldPath: z.string().optional(),
  sourceUrl: z.url(),
  via: z.enum(["autocua", "recorded"]),
  foundAt: when,
});
export type Investigation = z.infer<typeof InvestigationSchema>;

/** One node edit: the expression or code that reads the field, before and after. */
export const PatchSchema = z.object({ node: z.string(), before: z.string(), after: z.string() });
export type Patch = z.infer<typeof PatchSchema>;

/** A fix, and Mend's fix memory (`fixes` carries the Search and vector indexes). */
export const FixSchema = z.object({
  _id: id,
  workflowId: id,
  failureId: id.optional(),
  changeId: id.optional(),
  kind: z.enum(["naive", "structural"]),
  summary: z.string(), // plain words, shown in the UI and Slack
  /** Text Atlas Search and Voyage index: error message, field paths, vendor, version. */
  searchText: z.string(),
  patches: z.array(PatchSchema).min(1),
  patchedDefinition: z.unknown().optional(),
  embedding: z.array(z.number()).length(1024).optional(),
  createdAt: when,
  approvedBy: z.string().optional(),
  approvedAt: when.optional(),
});
export type Fix = z.infer<typeof FixSchema>;

export const CheckResultSchema = z.object({ name: z.string(), passed: z.boolean(), detail: z.string().optional() });
export type CheckResult = z.infer<typeof CheckResultSchema>;

/** One replayed run. `passed` is false if the run errored or any business check failed. */
export const ProofRunSchema = z.object({
  runId: id,
  passed: z.boolean(),
  error: z.string().optional(),
  checks: z.array(CheckResultSchema),
});
export type ProofRun = z.infer<typeof ProofRunSchema>;

export const ProofSchema = z.object({
  _id: id,
  fixId: id,
  workflowId: id,
  mode: z.enum(["live", "offline"]),
  runs: z.array(ProofRunSchema),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  verdict: z.enum(["green", "red"]), // green only when failed === 0
  createdAt: when,
});
export type Proof = z.infer<typeof ProofSchema>;

export const ApprovalSchema = z.object({
  _id: id,
  fixId: id,
  proofId: id,
  decision: z.enum(["approved", "rejected"]),
  by: z.string(),
  channel: z.enum(["slack", "app", "phone"]),
  decidedAt: when,
  appliedAt: when.optional(), // set once the patch is live on the platform
});
export type Approval = z.infer<typeof ApprovalSchema>;
