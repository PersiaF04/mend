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
  for (const route of ["/healthz", "/api/workflows", "/api/impacts", "/api/proofs", "/api/approvals", "/api/changes", "/api/stats/overview", "/api/vendors/upcoming"]) {
    assert.ok(spec.paths[route], `missing path ${route}`);
  }
});
