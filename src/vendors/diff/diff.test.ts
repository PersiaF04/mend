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

// Recorded from Stripe's OpenAPI spec (stripe/openapi), acacia → basil, trimmed to the two moves.
const acacia: OpenApiSpec = { info: { title: "Stripe API", version: "2024-12-18.acacia" }, components: { schemas: {
  invoice: { type: "object", properties: {
    id: { type: "string" },
    subscription: { anyOf: [{ type: "string" }, { $ref: "#/components/schemas/subscription" }], nullable: true, description: "The subscription that this invoice was prepared for, if any." },
  } },
  subscription: { type: "object", properties: {
    id: { type: "string" },
    current_period_end: { type: "integer", description: "End of the current period that the subscription has been invoiced for. At the end of this period, a new invoice will be created." },
    items: { type: "object", properties: { data: { type: "array", items: { type: "object", properties: { id: { type: "string" } } } } } },
  } },
} } };
const basil: OpenApiSpec = { info: { title: "Stripe API", version: "2025-03-31.basil" }, components: { schemas: {
  invoice: { type: "object", properties: {
    id: { type: "string" },
    parent: { type: "object", nullable: true, description: "The parent that generated this invoice", properties: {
      type: { type: "string", enum: ["quote_details", "subscription_details"] },
      subscription_details: { type: "object", nullable: true, properties: {
        subscription: { anyOf: [{ type: "string" }, { $ref: "#/components/schemas/subscription" }], description: "The subscription that generated this invoice" },
      } },
    } },
  } },
  subscription: { type: "object", properties: {
    id: { type: "string" },
    items: { type: "object", properties: { data: { type: "array", items: { type: "object", properties: {
      id: { type: "string" },
      current_period_end: { type: "integer", description: "The end time of this subscription item's current billing period." },
    } } } } },
  } },
} } };

test("Stripe Basil's two moves are reported as moves, not removals (#345)", () => {
  const moves = diffSpecs(acacia, basil).filter((c) => c.kind === "field-moved");
  assert.deepEqual(moves.map((c) => [c.fieldPath, c.after]), [
    ["invoice.subscription", "invoice.parent.subscription_details.subscription"],
    ["subscription.current_period_end", "subscription.items.data[].current_period_end"],
  ]);
  assert.ok(moves.every((c) => c.severity === "high"));
  assert.ok(!diffSpecs(acacia, basil).some((c) => c.kind === "field-removed" && /subscription$|current_period_end$/.test(c.fieldPath)));
});

test("a same-named new field is a move only when it is the clear match", () => {
  const old = spec({ properties: { owner: { type: "string", description: "The user who owns the deal" } } });
  const two = spec({ properties: {
    a: { type: "object", properties: { owner: { type: "string", description: "The user who owns this deal record" } } },
    b: { type: "object", properties: { owner: { type: "string", description: "Billing contact for invoices" } } },
  } });
  assert.deepEqual(diffSpecs(old, two).map((c) => [c.kind, c.after]), [["field-moved", "invoice.a.owner"]]);
  const tie = spec({ properties: { a: { type: "object", properties: { owner: { type: "string" } } }, b: { type: "object", properties: { owner: { type: "string" } } } } });
  assert.deepEqual(diffSpecs(old, tie).map((c) => c.kind), ["field-removed"], "two equally good targets: not a guess");
});
