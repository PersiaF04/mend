import { test } from "node:test";
import assert from "node:assert/strict";
import { ImpactSchema, RunSchema, VendorChangeSchema, WorkflowSchema } from "./types.ts";

const workflow = {
  _id: "wf-acme-n8n-send-invoice",
  platform: "n8n",
  externalId: "12",
  client: "Acme Gym",
  name: "Send invoice",
  version: 3,
  vendors: ["stripe"],
  fieldPaths: ["invoice.subscription"],
  nodes: [{ name: "Stripe Trigger", type: "n8n-nodes-base.stripeTrigger", vendor: "stripe", fieldPaths: ["invoice.subscription"] }],
};

test("Workflow parses and defaults node fieldPaths", () => {
  const parsed = WorkflowSchema.parse({ ...workflow, nodes: [{ name: "Email", type: "n8n-nodes-base.emailSend" }] });
  assert.deepEqual(parsed.nodes[0]?.fieldPaths, []);
  assert.throws(() => WorkflowSchema.parse({ ...workflow, platform: "ifttt" }));
});

test("Run turns ISO dates into Date and requires a status", () => {
  const run = { _id: "run-1", workflowId: workflow._id, client: "Acme Gym", platform: "n8n", startedAt: "2026-12-13T09:00:00Z", status: "success", steps: [{ node: "Stripe Trigger", input: {}, output: { id: "in_1" } }] };
  assert.ok(RunSchema.parse(run).startedAt instanceof Date);
  assert.throws(() => RunSchema.parse({ ...run, status: "ok" }));
});

test("VendorChange needs a source URL", () => {
  const change = { _id: "chg-stripe-basil", vendor: "stripe", version: "2025-03-31.basil", title: "Basil", removedFieldPaths: ["invoice.subscription"], changedFieldPaths: [], sourceUrl: "https://docs.stripe.com/changelog/basil", publishedAt: "2025-03-31" };
  assert.deepEqual(VendorChangeSchema.parse(change).replacements, []);
  assert.throws(() => VendorChangeSchema.parse({ ...change, sourceUrl: "not a url" }));
});

test("Impact names the node and field path", () => {
  const impact = { _id: "imp-1", changeId: "chg-stripe-basil", workflowId: workflow._id, client: "Acme Gym", platform: "n8n", node: "Stripe Trigger", fieldPath: "invoice.subscription", detectedAt: new Date() };
  assert.equal(ImpactSchema.parse(impact).node, "Stripe Trigger");
  assert.throws(() => ImpactSchema.parse({ ...impact, fieldPath: undefined }));
});

test("Impact severity defaults to medium and rejects unknown levels", () => {
  const impact = { _id: "imp-2", changeId: "c", workflowId: "w", client: "Acme Gym", platform: "make", node: "HTTP", fieldPath: "invoice.subscription", detectedAt: new Date() };
  assert.equal(ImpactSchema.parse(impact).severity, "medium");
  assert.equal(ImpactSchema.parse({ ...impact, severity: "high" }).severity, "high");
  assert.throws(() => ImpactSchema.parse({ ...impact, severity: "critical" }));
});
