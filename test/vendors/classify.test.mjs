import test from "node:test";
import assert from "node:assert/strict";
import {
  CLASSIFICATION_RULES,
  classifyChange,
  classifyChangeDetail,
} from "../../src/vendors/classify.ts";

const CASES = [
  ["customer_id was renamed to account_id", "rename"],
  ["Rename `deal_stage` to `pipeline_stage` in v2", "rename"],
  ["Field name changed from ownerId to assigneeId", "rename"],
  ["invoice.subscription was moved under invoice.parent.subscription_details", "move"],
  ["Moved `tax_rates` into `line_items.data[].taxes`", "move"],
  ["Attributes relocated to the nested metadata object", "move"],
  ["The amount field now returns a string instead of an integer", "type-change"],
  ["created_at format updated to ISO-8601", "type-change"],
  ["status changed from integer to string", "type-change"],
  ["Endpoint returns an array instead of a single object", "type-change"],
  ["Removed invoice.subscription from the API response", "remove"],
  ["HubSpot Pipelines v1 endpoints are deprecated", "remove"],
  ["legacy_token is no longer returned in webhook payloads", "remove"],
  ["Deprecated old_key and renamed to new_key", "rename"],
  ["Removed invoice.subscription and moved under invoice.parent", "move"],
  ["Added a new X-Request-Id response header", null],
  ["", null],
  ["   ", null],
];

test("classifyChange matches table-driven changelog wording patterns", () => {
  for (const [entry, expected] of CASES) {
    assert.equal(classifyChange(entry), expected, `entry: ${JSON.stringify(entry)}`);
  }
});

test("classifyChangeDetail returns kind and matched phrase", () => {
  const res = classifyChangeDetail("invoice.subscription was moved under invoice.parent");
  assert.deepEqual(res, { kind: "move", matched: "moved under" });
  assert.equal(classifyChangeDetail("Performance improvements and bug fixes"), null);
});

test("CLASSIFICATION_RULES covers all four ChangeKind values", () => {
  const kinds = CLASSIFICATION_RULES.map((r) => r.kind).sort();
  assert.deepEqual(kinds, ["move", "remove", "rename", "type-change"]);
});
