import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INVESTIGATION_TASKS,
  fixtureFor,
  parseRecordedInvestigation,
  taskFor,
} from "../../src/investigate/tasks.ts";

test("task registry holds both stripe-basil and hubspot-pipelines-v1", () => {
  assert.deepEqual(
    INVESTIGATION_TASKS.map((t) => t.id),
    ["stripe-basil", "hubspot-pipelines-v1"],
  );
  const stripe = taskFor("stripe-basil");
  const hubspot = taskFor("hubspot-pipelines-v1");
  assert.equal(stripe?.seedUrl, "https://docs.stripe.com/changelog");
  assert.equal(hubspot?.seedUrl, "https://developers.hubspot.com/changelog");
  assert.ok(hubspot?.expectedShape.includes("sourceUrl"));
  assert.equal(taskFor("nonexistent"), undefined);
});

test("hubspot fixture is marked as a stand-in and parses to Investigation", () => {
  const fixturePath = new URL("../../fixtures/investigate/hubspot-pipelines-v1.json", import.meta.url);
  const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
  assert.equal(raw.standIn, true);
  assert.equal(raw.status, "success");

  const inv = parseRecordedInvestigation("hubspot-pipelines-v1", raw);
  assert.equal(inv._id, "inv-hubspot-pipelines-v1");
  assert.equal(inv.via, "recorded");
  assert.equal(inv.sourceUrl, "https://developers.hubspot.com/changelog/pipelines-api-v1-sunset");
  assert.equal(inv.replacementFieldPath, "/crm/2026-09/pipelines/{objectType}");
  assert.ok(inv.foundAt instanceof Date);
  assert.match(inv.answer, /2026-09/);
});

test("fixtureFor serves the hubspot investigation offline and rejects unknown ids", () => {
  const inv = fixtureFor("hubspot-pipelines-v1");
  assert.ok(inv);
  assert.equal(inv.question, taskFor("hubspot-pipelines-v1")?.task);
  assert.equal(inv.via, "recorded");
  assert.equal(fixtureFor("unknown-task"), undefined);
});

test("parseRecordedInvestigation rejects non-success or invalid URLs", () => {
  const base = { status: "success", message: "ok", sourceUrl: "https://example.com", recordedAt: "2026-12-14T00:00:00Z" };
  assert.throws(() => parseRecordedInvestigation("hubspot-pipelines-v1", { ...base, status: "error" }));
  assert.throws(() => parseRecordedInvestigation("hubspot-pipelines-v1", { ...base, sourceUrl: "not-a-url" }));
});
