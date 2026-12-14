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
  workspaceId: id.optional(), // the owning agency; optional until every writer sets it (#149)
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
  channel: z.enum(["slack", "app", "phone"]),
  decidedAt: when,
  appliedAt: when.optional(), // set once the patch is live on the platform
});
export type Approval = z.infer<typeof ApprovalSchema>;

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
});
export type Client = z.infer<typeof ClientSchema>;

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

/** One past break on a client's workflow, with the fix and who signed it off. */
export const ReliabilityIncidentSchema = z.object({
  _id: id,
  vendor: z.string(),
  change: z.string(), // the vendor change, in the vendor's words
  workflowId: id,
  workflow: z.string(),
  platform: PlatformSchema,
  detectedAt: when,
  provenAt: when,
  approvedAt: when,
  minutesToProvenFix: z.number().nonnegative(),
  caughtBeforeCustomers: z.boolean(),
  failedRuns: z.number().int().nonnegative(),
  fixedBy: z.string(), // a member's display name
  approvedBy: z.string(),
});
export type ReliabilityIncident = z.infer<typeof ReliabilityIncidentSchema>;

export const ClientReliabilitySchema = z.object({
  client: z.object({ _id: id, name: z.string() }),
  runs90d: z.number().int().nonnegative(),
  uptime90d: z.number().min(0).max(1),
  series: z.array(SeriesPointSchema),
  incidents: z.array(ReliabilityIncidentSchema), // newest first
});
export type ClientReliability = z.infer<typeof ClientReliabilitySchema>;

/** A dated vendor change still to come, and the workspace's workflows it can break, per client. */
export const UpcomingVendorChangeSchema = z.object({
  changeId: z.string(),
  vendor: z.string(),
  title: z.string(),
  effectiveAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // a calendar date, UTC
  precision: z.enum(["day", "month"]), // "month" when the vendor names only the month
  daysLeft: z.number().int().nonnegative(),
  sourceUrl: z.url(),
  affectedWorkflows: z.number().int().nonnegative(),
  clients: z.array(z.object({ client: z.string(), workflows: z.array(z.object({ _id: id, name: z.string(), platform: PlatformSchema })) })),
});
export type UpcomingVendorChange = z.infer<typeof UpcomingVendorChangeSchema>;

/** The month an agency sends a client (src/report/month.ts), from the 90-day history. */
export const MonthSummarySchema = z.object({
  client: z.object({ _id: id, name: z.string() }),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  from: when,
  to: when, // exclusive; today for the month to date
  headline: z.string(),
  runs: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  uptime: z.number().min(0).max(1),
  previousUptime: z.number().min(0).max(1).nullable(), // the month before, for "up from"
  breaksCaughtBeforeCustomers: z.number().int().nonnegative(),
  breaksReachedCustomers: z.number().int().nonnegative(),
  fixes: z.array(ReliabilityIncidentSchema),
  series: z.array(SeriesPointSchema), // one point per day of the month
  upcoming: z.array(z.object({ vendor: z.string(), title: z.string(), effectiveAt: z.string(), daysLeft: z.number().int(), workflows: z.array(z.string()) })),
});
export type MonthSummary = z.infer<typeof MonthSummarySchema>;
