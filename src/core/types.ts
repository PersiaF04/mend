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
  detectedAt: when,
});
export type Impact = z.infer<typeof ImpactSchema>;
