import { test } from "node:test";
import assert from "node:assert/strict";
import { flattenSpec } from "./flatten.ts";
import type { OpenApiSpec } from "./types.ts";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

/** A Basil-shaped slice: invoice.parent -> subscription_details -> subscription. */
const basil: OpenApiSpec = {
  paths: { "/v1/invoices": { get: {}, post: {}, parameters: [] }, "/v1/invoices/create_preview": { post: {} } },
  components: {
    schemas: {
      invoice: { type: "object", properties: { parent: { anyOf: [ref("parent")], nullable: true } } },
      parent: {
        type: "object",
        required: ["type"],
        properties: {
          type: { type: "string", enum: ["quote_details", "subscription_details"] },
          subscription_details: { anyOf: [ref("sub_parent")], nullable: true },
        },
      },
      sub_parent: {
        type: "object",
        required: ["subscription"],
        "x-expandableFields": ["subscription"],
        properties: {
          subscription: { anyOf: [{ type: "string" }, ref("subscription")], description: "The subscription that generated this invoice" },
        },
      },
      subscription: { type: "object", properties: { items: { type: "object", properties: { data: { type: "array", items: ref("item") } } } } },
      item: { type: "object", properties: { current_period_end: { type: "integer" } } },
    },
  },
};

test("flattens the invoice.parent chain through $ref and anyOf", () => {
  const { fields } = flattenSpec(basil);
  assert.equal(fields.get("invoice.parent")?.type, "null|object");
  assert.deepEqual(fields.get("invoice.parent.type")?.enum, ["quote_details", "subscription_details"]);
  assert.equal(fields.get("invoice.parent.type")?.required, true);
  const sub = fields.get("invoice.parent.subscription_details.subscription");
  assert.deepEqual(sub, { type: "object|string", required: true, description: "The subscription that generated this invoice" });
});

test("arrays flatten as [] and expandable resources are not inlined", () => {
  const { fields } = flattenSpec(basil);
  assert.equal(fields.get("subscription.items.data[].current_period_end")?.type, "integer");
  assert.ok(![...fields.keys()].some((k) => k.startsWith("invoice.parent.subscription_details.subscription.")));
});

test("lists operations, not path-level keys", () => {
  assert.deepEqual([...flattenSpec(basil).endpoints].sort(), ["GET /v1/invoices", "POST /v1/invoices", "POST /v1/invoices/create_preview"]);
});

test("self-referencing schemas terminate", () => {
  const { fields } = flattenSpec({ components: { schemas: { node: { type: "object", properties: { child: ref("node") } } } } });
  assert.deepEqual([...fields.keys()], ["node.child"]);
});
