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
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
  platform: PlatformSchema,
  externalId: z.string(), // the workflow's id on its platform
  client: z.string(), // e.g. "Acme Gym"
  name: z.string(),
  version: z.number().int().nonnegative(),
  vendors: z.array(z.string()), // vendors any node talks to
  fieldPaths: z.array(z.string()), // union of node field paths, for indexed impact lookups
  nodes: z.array(WorkflowNodeSchema),
  definition: z.unknown().optional(), // raw platform JSON (n8n workflow JSON), patched by fixes
  sample: z.boolean().optional(), // onboarding sample data; DELETE /api/workspaces/sample removes it (#855)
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
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  startedAt: when,
  status: z.enum(["success", "error"]),
  vendorApiVersion: z.string().optional(), // e.g. "2025-02-24.acacia"
  steps: z.array(RunStepSchema),
  error: z.object({ node: z.string(), message: z.string() }).optional(),
  seeded: z.boolean().optional(), // seeded demo history, labelled "Example data" on screen (#705)
  outputText: z.string().optional(), // the message the run posted, when recorded with it (#723)
  sample: z.boolean().optional(), // onboarding sample data (#855)
});
export type Run = z.infer<typeof RunSchema>;

/** Agent-memory kinds (#707): episodic (a break, its payload and runs), semantic (a learned rename), procedural (an approved patch and its proof), state (an incident's status). */
export const MemoryKindSchema = z.enum(["episodic", "semantic", "procedural", "state"]);
export type MemoryKind = z.infer<typeof MemoryKindSchema>;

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
  memory: MemoryKindSchema.optional(), // "semantic"
});
export type VendorChange = z.infer<typeof VendorChangeSchema>;

/** One affected (workflow, node, field path) for a change. Written before anything fails. */
/** Where in a node a changed vendor field is read, for the UI to highlight: node "Get invoice", `$json.subscription`. */
export const ImpactHitSchema = z.object({
  nodeId: z.string(), // the platform's node, module or step id (the node name when the definition has none)
  nodeName: z.string(),
  fieldPath: z.string(), // the read as written in the node; the vendor path when the definition is unknown
});
export type ImpactHit = z.infer<typeof ImpactHitSchema>;

export const ImpactSchema = z.object({
  _id: id,
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
  changeId: id,
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  node: z.string(),
  fieldPath: z.string(),
  /** high: a raw HTTP/webhook node reads a removed field; medium: removed via a native node, or changed via HTTP; low: changed via a native node. */
  severity: z.enum(["high", "medium", "low"]).default("medium"),
  hits: z.array(ImpactHitSchema).optional(), // the exact reads, from the field-level dependency map (src/impact/deps)
  detectedAt: when,
});
export type Impact = z.infer<typeof ImpactSchema>;

/** A failed (or silently wrong) run, as Mend understands it. */
export const FailureSchema = z.object({
  _id: id,
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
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
  memory: MemoryKindSchema.optional(), // "episodic"
  embedding: z.array(z.number()).optional(), // 1024-dim voyage-3.5
});
export type Failure = z.infer<typeof FailureSchema>;

/** What the browser agent (AutoCua) found, with where it found it. */
export const InvestigationSchema = z.object({
  _id: id,
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
  failureId: id.optional(),
  question: z.string(),
  answer: z.string(),
  replacementFieldPath: z.string().optional(),
  sourceUrl: z.url(),
  quote: z.string().optional(), // the sentence on the source page that says so, shown as evidence
  via: z.enum(["autocua", "recorded"]),
  foundAt: when,
});
export type Investigation = z.infer<typeof InvestigationSchema>;

/** `investigation` on GET /api/stage/status (#951): AutoCua's latest finding for the live change's breaks, as JSON. */
export const StageInvestigationSchema = InvestigationSchema.pick({ answer: true, sourceUrl: true, quote: true, via: true }).extend({ foundAt: z.string().describe("ISO 8601 date-time") });
export type StageInvestigation = z.infer<typeof StageInvestigationSchema>;

/** One node edit: the expression or code that reads the field, before and after. */
export const PatchSchema = z.object({ node: z.string(), before: z.string(), after: z.string() });
export type Patch = z.infer<typeof PatchSchema>;

/** A fix, and Mend's fix memory (`fixes` carries the Search and vector indexes). */
export const FixSchema = z.object({
  _id: id,
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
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
  /** The memory eligibility fields (#707): whose API it fixed, approved by a person, not rolled back since. */
  vendor: z.string().optional(),
  approved: z.boolean().optional(),
  rolledBack: z.boolean().optional(),
  memory: MemoryKindSchema.optional(), // "procedural"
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
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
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
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
  fixId: id,
  proofId: id,
  decision: z.enum(["approved", "rejected"]),
  by: z.string(),
  channel: z.enum(["slack", "app", "phone", "auto"]), // "auto": Mend's auto-fix policy (#658), by "mend"
  decidedAt: when,
  appliedAt: when.optional(), // set once the patch is live on the platform
  rolledBackAt: when.optional(), // set by undo; a rolled-back fix is never auto-applied again (#658)
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** One fix-memory hit for a failure or change (#161): the "matches 2 past breaks" beat. */
export const MatchSchema = z.object({
  _id: id,
  workspaceId: id.optional(),
  failureId: id.optional(),
  changeId: id.optional(),
  fixId: id, // the remembered fix that matched
  workflowId: id.optional(), // the workflow that fix was written for
  label: z.string(), // "lexical #1 · semantic #2 → fused #1"
  ranks: z.object({ lexical: z.number().int().positive().optional(), semantic: z.number().int().positive().optional() }),
  fused: z.number().int().positive(),
  score: z.number().optional(),
  createdAt: when,
});
export type Match = z.infer<typeof MatchSchema>;

/** The signed receipt for an approval decision; `_id` mirrors the approval it signs (#161). */
export const ApprovalReceiptSchema = z.object({ _id: id, hash: z.string().regex(/^[0-9a-f]{64}$/), signedAt: when });
export type ApprovalReceipt = z.infer<typeof ApprovalReceiptSchema>;

// ---- Product layer (#149): the agency, its people, clients and platform accounts ----

export const RoleSchema = z.enum(["owner", "engineer", "viewer"]);
export type Role = z.infer<typeof RoleSchema>;

/** An agency. `demo` marks the seeded, read/approve-only demo workspace. */
export const WorkspaceSchema = z.object({
  _id: id,
  name: z.string().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/),
  plan: z.enum(["demo", "free", "team"]).default("free"),
  demo: z.boolean().default(false),
  createdAt: when,
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

/** A person in a workspace. `userId` is "github:<id>" or "demo". */
export const MemberSchema = z.object({
  _id: id,
  workspaceId: id,
  userId: id,
  login: z.string().min(1),
  name: z.string().optional(),
  avatarUrl: z.url().optional(),
  role: RoleSchema,
  joinedAt: when,
});
export type Member = z.infer<typeof MemberSchema>;

/** A pending teammate invite; the link carries a signed token naming this id. */
export const InviteSchema = z.object({
  _id: id,
  workspaceId: id,
  role: RoleSchema,
  createdBy: id,
  expiresAt: when,
  acceptedBy: id.optional(),
});
export type Invite = z.infer<typeof InviteSchema>;

/** One of the agency's clients, e.g. "Acme Gym". */
export const ClientSchema = z.object({
  _id: id,
  workspaceId: id,
  name: z.string().min(1).max(80),
  contactEmail: z.email().optional(),
  reportEmail: z.email().optional(),
  createdAt: when,
  sample: z.boolean().optional(), // onboarding sample data (#855)
});
export type Client = z.infer<typeof ClientSchema>;

// ---- Onboarding sample data (#855): POST /api/workspaces {sample: true}, DELETE /api/workspaces/sample ----

/** POST /api/workspaces. `sample: true` also seeds 2 sample clients, their workflows and run history. */
export const CreateWorkspaceRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: WorkspaceSchema.shape.slug.optional(),
  sample: z.boolean().optional(),
});
export type CreateWorkspaceRequest = z.infer<typeof CreateWorkspaceRequestSchema>;

/** How many `sample: true` documents were seeded or removed. */
export const SampleCountsSchema = z.object({ clients: z.number().int().nonnegative(), workflows: z.number().int().nonnegative(), runs: z.number().int().nonnegative() });
export type SampleCounts = z.infer<typeof SampleCountsSchema>;

/** 201 from POST /api/workspaces: the workspace, plus `sample` counts when it was asked for. */
export const CreateWorkspaceResponseSchema = WorkspaceSchema.extend({ sample: SampleCountsSchema.optional() });
export type CreateWorkspaceResponse = z.infer<typeof CreateWorkspaceResponseSchema>;

/** 200 from DELETE /api/workspaces/sample (owner): what was removed; all zeros when there was none. */
export const RemoveSampleResponseSchema = z.object({ removed: SampleCountsSchema });
export type RemoveSampleResponse = z.infer<typeof RemoveSampleResponseSchema>;

/** An AES-256-GCM envelope (src/crypto/envelope.ts); base64 fields, `v` is the key version. */
export const SealedSecretSchema = z.object({ v: z.number().int().positive(), iv: z.string(), tag: z.string(), data: z.string() });
export type SealedSecret = z.infer<typeof SealedSecretSchema>;

/** A client's platform account. `secret` is stored sealed and never leaves the server. */
export const ConnectionSchema = z.object({
  _id: id,
  workspaceId: id,
  clientId: id,
  platform: PlatformSchema,
  baseUrl: z.url(),
  status: z.enum(["connected", "error", "untested"]).default("untested"),
  statusDetail: z.string().optional(),
  testedAt: when.optional(),
  secret: SealedSecretSchema,
  secretLast4: z.string().max(4),
  createdAt: when,
});
export type Connection = z.infer<typeof ConnectionSchema>;
/** What the API returns for a connection: everything but the sealed secret. */
export const ConnectionViewSchema = ConnectionSchema.omit({ secret: true });
export type ConnectionView = z.infer<typeof ConnectionViewSchema>;

export const AuditActionSchema = z.enum(["connect", "disconnect", "invite", "join", "approve", "apply", "reject", "create", "update", "delete", "sign-in"]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

/** Append-only: who did what, to what, and when. Never updated or deleted. */
export const AuditEventSchema = z.object({
  _id: id,
  workspaceId: id,
  actor: id, // a userId, or "slack:<user>" / "system"
  action: AuditActionSchema,
  target: z.object({ type: z.string().min(1), id }),
  detail: z.record(z.string(), z.unknown()).optional(),
  at: when,
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

/** Where a workspace's alerts and digests go. One document per workspace; `_id` is the workspaceId. */
export const NotificationSettingsInputSchema = z.object({
  /** A Slack channel name ("#client-alerts") or id ("C0123ABCD"); unset means no Slack posts. */
  slackChannel: z.string().trim().regex(/^(#?[a-z0-9][a-z0-9._-]{0,79}|[CG][A-Z0-9]{8,})$/, "a Slack channel name or id").optional(),
  emailRecipients: z.array(z.email()).max(20).default([]),
  digest: z.enum(["off", "daily", "weekly"]).default("weekly"),
  breakAlerts: z.boolean().default(true),
});
export const NotificationSettingsSchema = NotificationSettingsInputSchema.extend({
  _id: id,
  workspaceId: id,
  updatedAt: when,
  updatedBy: id.optional(),
});
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;

// ---- 90-day history (seeded for the demo workspace; read by the analytics endpoints) ----

/** One workflow's runs on one UTC day. `run_daily` is a time-series collection on `day`, meta `meta`. */
export const RunDaySchema = z.object({
  day: when,
  meta: z.object({ workspaceId: id, workflowId: id, client: z.string(), platform: PlatformSchema }),
  runs: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});
export type RunDay = z.infer<typeof RunDaySchema>;

/** A vendor change that already happened, kept apart from `vendor_changes` (which triggers impact analysis). */
export const PastChangeSchema = z.object({
  _id: id,
  workspaceId: id,
  vendor: z.string(),
  title: z.string(),
  effectiveAt: when,
  workflowIds: z.array(id),
});
export type PastChange = z.infer<typeof PastChangeSchema>;

/** One workflow broken (or about to be) by a past change, and how it was fixed. */
export const IncidentSchema = z.object({
  _id: id,
  workspaceId: id,
  changeId: id,
  workflowId: id,
  client: z.string(),
  platform: PlatformSchema,
  detectedAt: when,
  provenAt: when, // the fix went green on replay
  approvedAt: when,
  fixedBy: id, // the member who wrote the fix
  approvedBy: id,
  caughtBeforeCustomers: z.boolean(),
  failedRuns: z.number().int().nonnegative(), // customer-visible failed runs before the fix
  summary: z.string(),
});
export type Incident = z.infer<typeof IncidentSchema>;

// ---- analytics responses (GET /api/stats/overview, /api/clients/:id/reliability, /api/vendors/upcoming) ----

/** One UTC day of a series: runs, failed runs, that day's uptime and the 7-day rolling uptime (0..1). */
export const SeriesPointSchema = z.object({
  day: when,
  runs: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  uptime: z.number().min(0).max(1),
  uptime7d: z.number().min(0).max(1),
});
export type SeriesPoint = z.infer<typeof SeriesPointSchema>;

export const StatsOverviewSchema = z.object({
  workflowsGuarded: z.number().int().nonnegative(),
  breaksCaughtBeforeCustomers: z.number().int().nonnegative(),
  breaksTotal: z.number().int().nonnegative(),
  meanMinutesToProvenFix: z.number().nonnegative().nullable(), // null until a break has been caught
  hoursSaved: z.number().nonnegative(),
  /** How hoursSaved is counted, in plain words for a "Details" disclosure. */
  hoursSavedBasis: z.string(),
  runs90d: z.number().int().nonnegative(),
  uptime90d: z.number().min(0).max(1),
  series: z.array(SeriesPointSchema), // 90 days, densified: one point per day
});
export type StatsOverview = z.infer<typeof StatsOverviewSchema>;

/** One past break of a client's workflow, as the client detail page lists it. */
export const ReliabilityIncidentSchema = z.object({
  vendor: z.string(),
  change: z.string(), // the vendor change's title
  workflow: z.string(), // the workflow's name (its id when the workflow is gone)
  platform: PlatformSchema,
  detectedAt: when,
  minutesToProvenFix: z.number().int().nonnegative(),
  caughtBeforeCustomers: z.boolean(),
  failedRuns: z.number().int().nonnegative(),
  fixedBy: id,
  approvedBy: id,
});
export type ReliabilityIncident = z.infer<typeof ReliabilityIncidentSchema>;

/** GET /api/clients/:id/reliability: one client's 90 days and its recent breaks, newest first. */
export const ClientReliabilitySchema = z.object({
  clientId: id,
  uptime90d: z.number().min(0).max(1),
  runs90d: z.number().int().nonnegative(),
  series: z.array(SeriesPointSchema),
  incidents: z.array(ReliabilityIncidentSchema),
});
export type ClientReliability = z.infer<typeof ClientReliabilitySchema>;

/** GET /api/vendors/upcoming: dated vendor deadlines ahead, and how many of the workspace's workflows use that vendor. */
export const UpcomingVendorChangeSchema = z.object({
  vendor: z.string(),
  changeId: id,
  deadline: z.string(), // YYYY-MM-DD
  daysLeft: z.number().int().nonnegative(),
  source: z.string(),
  precision: z.literal("month").optional(),
  approx: z.boolean().optional(),
  workflowsUsingVendor: z.number().int().nonnegative(),
});
export const UpcomingVendorChangesSchema = z.object({ withinDays: z.number().int().positive(), changes: z.array(UpcomingVendorChangeSchema) });
export type UpcomingVendorChanges = z.infer<typeof UpcomingVendorChangesSchema>;

// ---- stage timings for the closing beat (#798): first fix (a person approved) vs second (from memory) ----

/** The fix that needed a person. Times are server timestamps (ISO); the browser never runs a stopwatch. */
export interface StageTimingFirst {
  incidentId: string;
  detectedAt: string;
  verifiedAt?: string; // the patch is live on the platform; absent until it is
  approvedBy?: string;
}

/** The next break, matched from Atlas memory and applied with no one tapping Approve. */
export interface StageTimingSecond {
  incidentId: string;
  detectedAt: string;
  verifiedAt?: string;
  fromMemory: true;
  fixId: string; // the remembered fix that matched
  method: "rankFusion" | "app-rrf";
  queryMs?: number; // measured wall time of the similar() query; absent when it was not measured, never estimated
}

/** `stageTimings` on GET /api/stage/status: `{}` until a stage run has an approved fix. */
export interface StageTimings {
  first?: StageTimingFirst;
  second?: StageTimingSecond;
}
