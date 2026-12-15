import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { buildOpenApiSpec, renderOpenApiYaml, SPEC_PATH } from "./openapi.ts";

test("docs/api/openapi.yaml matches freshly generated Zod OpenAPI spec", () => {
  const onDisk = readFileSync(SPEC_PATH, "utf8");
  assert.equal(onDisk, renderOpenApiYaml());
});

test("generated OpenAPI spec is valid 3.1.0 with core schemas and routes", () => {
  const parsed = parse(renderOpenApiYaml()) as Record<string, unknown>;
  assert.equal(parsed.openapi, "3.1.0");
  const spec = buildOpenApiSpec() as { components: { schemas: Record<string, unknown> }; paths: Record<string, unknown> };
  for (const name of ["Workflow", "Impact", "Failure", "Fix", "Proof", "Approval", "VendorChange"]) {
    assert.ok(spec.components.schemas[name], `missing schema ${name}`);
  }
  for (const route of ["/healthz", "/api/workflows", "/api/impacts", "/api/proofs", "/api/approvals", "/api/changes"]) {
    assert.ok(spec.paths[route], `missing path ${route}`);
  }
});

test("the analytics and report endpoints are in the spec, behind the session cookie (#410)", () => {
  const spec = buildOpenApiSpec() as { paths: Record<string, { get?: { security?: unknown[] } }>; components: { schemas: Record<string, unknown> } };
  for (const route of ["/api/stats/overview", "/api/clients/{id}/reliability", "/api/clients/{id}/report", "/api/vendors/upcoming"]) {
    assert.deepEqual(spec.paths[route]?.get?.security, [{ sessionCookie: [] }], route);
  }
  for (const name of ["StatsOverview", "ClientReliability", "ClientReport", "UpcomingVendorChanges"]) assert.ok(spec.components.schemas[name], name);
});

test("GET /api/fixes/{id} returns a Fix or 404, the contract /approve reads (#924)", () => {
  const spec = buildOpenApiSpec() as { paths: Record<string, { get?: { responses: Record<string, { content?: Record<string, { schema: unknown }> }> } }> };
  const responses = spec.paths["/api/fixes/{id}"]?.get?.responses;
  assert.deepEqual(responses?.["200"]?.content?.["application/json"]?.schema, { $ref: "#/components/schemas/Fix" });
  assert.ok(responses?.["404"]);
});
