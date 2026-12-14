import test from "node:test";
import assert from "node:assert/strict";
import { changeFor } from "../../src/vendors/registry.ts";
import {
  salesforceApi21To30,
  salesforceApi31To40,
  SALESFORCE_SAFE_VERSION,
} from "../../src/vendors/records/salesforce-api.ts";

test("both Salesforce retirements are registered", () => {
  assert.equal(changeFor("salesforce-api-v21-v30-retired"), salesforceApi21To30);
  assert.equal(changeFor("salesforce-api-v31-v40-retirement"), salesforceApi31To40);
});

test("records cite Salesforce's retirement articles", () => {
  for (const record of [salesforceApi21To30, salesforceApi31To40]) {
    assert.match(record.changelogUrl, /^https:\/\/help\.salesforce\.com\/s\/articleView\?id=\d+&type=1$/);
    assert.ok(record.announcedAt < record.effectiveAt);
  }
});

test("every retired version moves REST, SOAP and Bulk to the safe version", () => {
  const froms = salesforceApi21To30.replacements.map((r) => r.from);
  assert.equal(froms.length, 40);
  for (const from of ["/services/data/v21.0", "/services/Soap/u/30.0", "/services/Soap/c/25.0", "/services/async/30.0"]) {
    assert.ok(froms.includes(from), from);
  }
  assert.ok(!froms.includes("/services/data/v31.0"));
  const rest = salesforceApi21To30.replacements.find((r) => r.from === "/services/data/v30.0");
  assert.deepEqual(rest, { from: "/services/data/v30.0", to: `/services/data/v${SALESFORCE_SAFE_VERSION}`, kind: "move" });
});

test("no replacement targets a version scheduled for retirement", () => {
  for (const record of [salesforceApi21To30, salesforceApi31To40]) {
    for (const { to } of record.replacements) assert.match(to ?? "", /41\.0$/);
  }
});
