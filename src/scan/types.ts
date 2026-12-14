/** The onboarding scan (#357) in Atlas (`scans`), one per connection, id `scan-<connectionId>`. */
import { z } from "zod";
import { ImpactSchema, PlatformSchema } from "../core/types.ts";

export const SCANS = "scans";

export const ScanStatusSchema = z.enum(["queued", "listing", "analyzing", "done", "error"]);
export type ScanStatus = z.infer<typeof ScanStatusSchema>;
export const RUNNING: readonly ScanStatus[] = ["queued", "listing", "analyzing"];

/** One workflow a known vendor change will break (it reads a removed field), with the change. */
export const AtRiskSchema = z.object({
  workflowId: z.string(), name: z.string(), client: z.string(), platform: PlatformSchema,
  changeId: z.string(), changeTitle: z.string(), vendor: z.string(),
  severity: ImpactSchema.shape.severity,
  fieldPaths: z.array(z.string()),
});
export type AtRisk = z.infer<typeof AtRiskSchema>;

/** A stage event, in order; the SSE stream replays these as `event: <stage>`. */
export const ScanStageSchema = z.object({ stage: ScanStatusSchema, at: z.coerce.date(), message: z.string() });
export type ScanStage = z.infer<typeof ScanStageSchema>;

export const ScanSchema = z.object({
  _id: z.string(), workspaceId: z.string(), connectionId: z.string(), clientId: z.string(), platform: PlatformSchema,
  /** "sample" when the connection is seeded sample data. */
  source: z.enum(["sample", "n8n", "make", "zapier"]),
  status: ScanStatusSchema,
  counts: z.object({ workflows: z.number().int(), changes: z.number().int(), impacts: z.number().int(), atRisk: z.number().int(), review: z.number().int() }),
  atRisk: z.array(AtRiskSchema),
  stages: z.array(ScanStageSchema),
  error: z.string().optional(),
  startedAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  finishedAt: z.coerce.date().optional(),
  ms: z.number().optional(),
});
export type Scan = z.infer<typeof ScanSchema>;

export const scanIdFor = (connectionId: string) => `scan-${connectionId}`;
