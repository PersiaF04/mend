import { test } from "node:test";
import assert from "node:assert/strict";
import { diffSpecs } from "./diff.ts";
import type { OpenApiSchema, OpenApiSpec } from "./types.ts";

const spec = (invoice: OpenApiSchema, paths: OpenApiSpec["paths"] = {}): OpenApiSpec => ({
  paths,
  components: { schemas: { invoice: { type: "object", ...invoice } } },
});

test("an endpoint removed in the new version is high severity", () => {
  const changes = diffSpecs(spec({}, { "/v1/invoices/upcoming": { get: {} } }), spec({}, { "/v1/invoices/create_preview": { post: {} } }));
  assert.deepEqual(changes, [
    { kind: "endpoint-removed", fieldPath: "GET /v1/invoices/upcoming", before: "GET /v1/invoices/upcoming", after: null, severity: "high" },
  ]);
});

test("a removed object reports once, not per nested field", () => {
  const old = spec({ properties: { id: { type: "string" }, discount: { type: "object", properties: { coupon: { type: "string" } } } } });
  const changes = diffSpecs(old, spec({ properties: { id: { type: "string" } } }));
  assert.deepEqual(changes, [{ kind: "field-removed", fieldPath: "invoice.discount", before: "object", after: null, severity: "high" }]);
});

test("a type change that drops a type is high, a widening is medium", () => {
  const old = spec({ properties: { total: { type: "integer" }, memo: { type: "string" } } });
  const now = spec({ properties: { total: { type: "string" }, memo: { type: "string", nullable: true } } });
  assert.deepEqual(diffSpecs(old, now), [
    { kind: "type-changed", fieldPath: "invoice.memo", before: "string", after: "null|string", severity: "medium" },
    { kind: "type-changed", fieldPath: "invoice.total", before: "integer", after: "string", severity: "high" },
  ]);
});

test("newly required fields and narrowed enums are reported", () => {
  const old = spec({ properties: { status: { type: "string", enum: ["draft", "open", "paid", "void"] }, currency: { type: "string" } } });
  const now = spec({
    required: ["currency"],
    properties: { status: { type: "string", enum: ["draft", "open", "paid"] }, currency: { type: "string" } },
  });
  assert.deepEqual(diffSpecs(old, now), [
    { kind: "newly-required", fieldPath: "invoice.currency", before: "optional", after: "required", severity: "medium" },
    { kind: "enum-narrowed", fieldPath: "invoice.status", before: "draft,open,paid,void", after: "draft,open,paid", severity: "medium" },
  ]);
});

test("additions are not breaking", () => {
  const old = spec({ properties: { status: { type: "string", enum: ["draft"] } } }, { "/v1/invoices": { get: {} } });
  const now = spec(
    { properties: { status: { type: "string", enum: ["draft", "open"] }, parent: { type: "object" } } },
    { "/v1/invoices": { get: {}, post: {} } },
  );
  assert.deepEqual(diffSpecs(old, now), []);
});
