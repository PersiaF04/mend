import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { z, type ZodType } from "zod";
import {
  ApprovalSchema,
  ClientReliabilitySchema,
  CreateWorkspaceRequestSchema,
  CreateWorkspaceResponseSchema,
  FailureSchema,
  FixSchema,
  ImpactSchema,
  ProofSchema,
  RemoveSampleResponseSchema,
  StageInvestigationSchema,
  StatsOverviewSchema,
  UpcomingVendorChangesSchema,
  VendorChangeSchema,
  WorkflowSchema,
} from "../core/types.ts";
import { ReportModelSchema } from "../report/model.ts";
import { readVersion } from "../version.ts";

export const SPEC_PATH = new URL("../../docs/api/openapi.yaml", import.meta.url);

const RankedFixSchema = FixSchema.extend({
  score: z.number(),
  scoreDetails: z.object({ label: z.string(), ranks: z.record(z.string(), z.number().optional()), fused: z.number(), method: z.string() }),
});
const ProofReplaySchema = ProofSchema.extend({
  total: z.number().int().nonnegative(),
  red: z.array(z.object({ runId: z.string(), oneOff: z.boolean(), error: z.string().optional() })),
});
const ApprovalResponseSchema = ApprovalSchema.extend({
  applied: z.array(z.object({ platform: z.string(), ok: z.boolean(), detail: z.string().optional() })).optional(),
});

const SCHEMAS: Record<string, ZodType> = {
  Workflow: WorkflowSchema,
  Impact: ImpactSchema,
  Failure: FailureSchema,
  Fix: FixSchema,
  RankedFix: RankedFixSchema,
  Proof: ProofSchema,
  ProofReplay: ProofReplaySchema,
  Approval: ApprovalSchema,
  ApprovalResponse: ApprovalResponseSchema,
  VendorChange: VendorChangeSchema,
  ShipChangeRequest: VendorChangeSchema.partial(),
  Error: z.object({ error: z.string(), message: z.string(), reqId: z.string().optional() }),
  Health: z.object({ ok: z.boolean(), error: z.string().optional() }),
  Version: z.object({ version: z.string(), sha: z.string() }),
  ShipResponse: z.object({ id: z.string() }),
  ProveRequest: z.object({ workflowId: z.string().min(1), fix: z.enum(["naive", "structural"]) }),
  ApproveRequest: z.object({ proofId: z.string().min(1), by: z.string().optional() }),
  DecisionRequest: z.object({ approved: z.boolean(), by: z.string().optional() }),
  SecondBreakResponse: z.object({ failureId: z.string() }),
  StatsOverview: StatsOverviewSchema,
  ClientReliability: ClientReliabilitySchema,
  ClientReport: ReportModelSchema,
  UpcomingVendorChanges: UpcomingVendorChangesSchema,
  CreateWorkspaceRequest: CreateWorkspaceRequestSchema,
  CreateWorkspaceResponse: CreateWorkspaceResponseSchema,
  RemoveSampleResponse: RemoveSampleResponseSchema,
  ProductError: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
  StageInvestigation: StageInvestigationSchema,
};

function toSchema(schema: ZodType): Record<string, unknown> {
  const out = z.toJSONSchema(schema, {
    unrepresentable: "any",
    override(ctx) {
      if (ctx.zodSchema._zod.def.type === "date") {
        ctx.jsonSchema.type = "string";
        ctx.jsonSchema.format = "date-time";
      }
    },
  }) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const arr = (name: string) => ({ type: "array", items: ref(name) });
const wrap = (key: string, name: string) => ({ type: "object", properties: { [key]: arr(name) }, required: [key] });
const json = (schema: Record<string, unknown>) => ({ content: { "application/json": { schema } } });
const res = (description: string, schema: Record<string, unknown>) => ({ description, ...json(schema) });
const err = (description: string) => res(description, ref("Error"));
const idParam = [{ name: "id", in: "path", required: true, schema: { type: "string" } }];
const auth = [{ bearerAuth: [] }];
/** The product API (#149): a signed session cookie, scoped to the session's workspace. */
const session = [{ sessionCookie: [] }];
const productErr = (description: string) => res(description, ref("ProductError"));
const sessionErrors = { "401": productErr("No session"), "403": productErr("Not a member of this workspace") };

export function buildOpenApiSpec(): Record<string, unknown> {
  const schemas = Object.fromEntries(Object.entries(SCHEMAS).map(([k, s]) => [k, toSchema(s)]));
  return {
    openapi: "3.1.0",
    info: { title: "Mend API", version: readVersion() },
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" }, sessionCookie: { type: "apiKey", in: "cookie", name: "mend_session" } },
      schemas,
    },
    paths: {
      "/healthz": { get: { responses: { "200": res("Healthy", ref("Health")) } } },
      "/readyz": { get: { responses: { "200": res("Ready", ref("Health")), "503": res("Unavailable", ref("Health")) } } },
      "/api/version": { get: { responses: { "200": res("Build version", ref("Version")) } } },
      "/api/workflows": { get: { responses: { "200": res("Workflows", arr("Workflow")) } } },
      "/api/impacts": {
        get: {
          parameters: [{ name: "changeId", in: "query", required: false, schema: { type: "string" } }],
          responses: { "200": res("Impacts", arr("Impact")) },
        },
      },
      "/api/failures/{id}": { get: { parameters: idParam, responses: { "200": res("Failure", ref("Failure")), "404": err("Not found") } } },
      "/api/failures/{id}/matches": { get: { parameters: idParam, responses: { "200": res("Matching fixes", wrap("results", "RankedFix")) } } },
      "/api/proofs/{id}": { get: { parameters: idParam, responses: { "200": res("Proof", ref("Proof")), "404": err("Not found") } } },
      "/api/proofs": {
        post: {
          requestBody: { required: true, ...json(ref("ProveRequest")) },
          responses: { "201": res("Proof created", ref("ProofReplay")), "400": err("Invalid request") },
        },
      },
      "/api/fixes/{id}": { get: { parameters: idParam, responses: { "200": res("Fix", ref("Fix")), "404": err("Not found") } } },
      "/api/events": { get: { responses: { "200": { description: "SSE change stream", content: { "text/event-stream": { schema: { type: "string" } } } } } } },
      "/api/changes": {
        post: {
          security: auth,
          requestBody: { required: true, ...json(ref("ShipChangeRequest")) },
          responses: { "202": res("Change queued", ref("ShipResponse")), "401": err("Unauthorized") },
        },
      },
      "/api/changes/{id}": { get: { parameters: idParam, responses: { "200": res("Vendor change", ref("VendorChange")), "404": err("Not found") } } },
      "/api/changes/{id}/ship": {
        post: { security: auth, parameters: idParam, responses: { "202": res("Change queued", ref("ShipResponse")), "401": err("Unauthorized") } },
      },
      "/api/search": {
        get: {
          parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }],
          responses: { "200": res("Search results", wrap("results", "RankedFix")) },
        },
      },
      "/api/approvals": {
        get: { responses: { "200": res("Approvals", wrap("approvals", "Approval")) } },
        post: {
          security: auth,
          requestBody: { required: true, ...json(ref("ApproveRequest")) },
          responses: { "201": res("Approved", ref("ApprovalResponse")), "401": err("Unauthorized") },
        },
      },
      "/api/demo/second-break": {
        post: { security: auth, responses: { "202": res("Second break queued", ref("SecondBreakResponse")), "401": err("Unauthorized") } },
      },
      "/api/incidents/{id}": { get: { parameters: idParam, responses: { "200": res("Incident state", { type: "object" }), "404": err("Not found") } } },
      "/api/incidents/{id}/decision": {
        post: {
          security: auth,
          parameters: idParam,
          requestBody: { required: true, ...json(ref("DecisionRequest")) },
          responses: { "200": res("Decision applied", { type: "object" }), "401": err("Unauthorized") },
        },
      },
      "/api/stats/overview": {
        get: { security: session, responses: { "200": res("The workspace's 90 days: breaks caught, hours saved, daily uptime", ref("StatsOverview")), ...sessionErrors } },
      },
      "/api/clients/{id}/reliability": {
        get: {
          security: session,
          parameters: idParam,
          responses: { "200": res("One client's 90-day uptime and recent breaks", ref("ClientReliability")), ...sessionErrors, "404": productErr("No such client in this workspace") },
        },
      },
      "/api/clients/{id}/report": {
        get: {
          security: session,
          parameters: [...idParam, { name: "month", in: "query", required: false, schema: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } }],
          responses: {
            "200": res("The client's monthly proof report", ref("ClientReport")),
            "400": productErr("month must be YYYY-MM"),
            ...sessionErrors,
            "404": productErr("No such client in this workspace"),
          },
        },
      },
      "/api/stage/status": {
        get: {
          security: [{ sessionCookie: [] }, { bearerAuth: [] }],
          responses: {
            "200": res("The /stage strip's countdown, stageTimings and AutoCua's latest finding (null until one is stored)", {
              type: "object",
              properties: { investigation: { oneOf: [ref("StageInvestigation"), { type: "null" }] }, stageTimings: { type: "object" } },
              required: ["investigation", "stageTimings"],
            }),
            "401": err("Not signed in"),
          },
        },
      },
      "/api/vendors/upcoming": {
        get: {
          security: session,
          parameters: [{ name: "days", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 730, default: 180 } }],
          responses: { "200": res("Dated vendor deadlines ahead, soonest first", ref("UpcomingVendorChanges")), ...sessionErrors },
        },
      },
    },
  };
}

export function renderOpenApiYaml(): string {
  const header = "# Generated from src/core/types.ts Zod schemas by src/client/openapi.ts. Do not edit by hand.\n";
  return header + stringify(buildOpenApiSpec(), { lineWidth: 120 });
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  const yaml = renderOpenApiYaml();
  if (process.argv.includes("--check")) {
    if (readFileSync(SPEC_PATH, "utf8") !== yaml) {
      console.error("docs/api/openapi.yaml is stale. Run: node src/client/openapi.ts");
      process.exit(1);
    }
  } else {
    mkdirSync(new URL(".", SPEC_PATH), { recursive: true });
    writeFileSync(SPEC_PATH, yaml, "utf8");
  }
}
