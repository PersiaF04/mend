import { test } from "node:test";
import assert from "node:assert/strict";
import { VendorChangeSchema } from "../../core/types.ts";
import type { SpecChange } from "./types.ts";
import { toVendorChange } from "./vendor-change.ts";

test("a spec diff becomes a core VendorChange, with each move as a replacement (#345)", () => {
  const changes: SpecChange[] = [
    { kind: "endpoint-removed", fieldPath: "GET /v1/invoices/upcoming", before: "GET /v1/invoices/upcoming", after: null, severity: "high" },
    { kind: "field-moved", fieldPath: "invoice.subscription", before: "invoice.subscription", after: "invoice.parent.subscription_details.subscription", severity: "high" },
    { kind: "field-removed", fieldPath: "invoice.discount", before: "object", after: null, severity: "high" },
    { kind: "type-changed", fieldPath: "invoice.total", before: "integer", after: "string", severity: "high" },
    { kind: "enum-narrowed", fieldPath: "invoice.status", before: "draft,open", after: "draft", severity: "medium" },
  ];
  const c = toVendorChange(changes, { vendor: "stripe", version: "2025-03-31.basil", sourceUrl: "https://docs.stripe.com/changelog/basil", publishedAt: new Date("2025-03-31T00:00:00Z") });
  assert.ok(VendorChangeSchema.safeParse(c).success);
  assert.equal(c._id, "chg-stripe-2025-03-31.basil");
  assert.deepEqual(c.removedFieldPaths, ["GET /v1/invoices/upcoming", "invoice.subscription", "invoice.discount"]);
  assert.deepEqual(c.changedFieldPaths, ["invoice.total", "invoice.status"]);
  assert.deepEqual(c.replacements, [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription", note: "moved (OpenAPI spec diff)" }]);
  assert.equal(c.title, "stripe 2025-03-31.basil: 3 removed or moved, 2 changed");
});
