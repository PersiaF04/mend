import { test } from "node:test";
import assert from "node:assert/strict";
import type { N8nExecution } from "../adapters/types.ts";
import { FailureSchema, RunSchema, type Workflow } from "../core/types.ts";
import { missingFieldPath, toFailure, toRun } from "./normalise.ts";

/** Execution 6214 of the live workflow: a Basil invoice.paid with no invoice.subscription. */
const basilEvent = {
  body: {
    api_version: "2025-03-31.basil",
    data: { object: { id: "in_demo_0042", amount_paid: 4900, parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } } },
  },
};
const mapped = { invoice_id: "in_demo_0042", subscription_id: "", amount_paid: 4900 };
const exec: N8nExecution = {
  id: "6214",
  workflowId: "3uYBw1cQvJGTzd5G",
  status: "error",
  startedAt: "2026-12-14T11:52:10.114Z",
  runData: { "Stripe invoice.paid": [basilEvent], "Map invoice to deal": [mapped], "Has subscription id?": [mapped], "Fail: no subscription id": [] },
  error: { node: "Fail: no subscription id", message: "Renewal deal has no subscription id (invoice in_demo_0042)" },
};
const link = (to: string) => ({ main: [[{ node: to }]] });
const wf: Workflow = {
  _id: "wf-acme-n8n-send-invoice",
  platform: "n8n",
  externalId: "3uYBw1cQvJGTzd5G",
  client: "Acme Gym",
  name: "Send invoice",
  version: 1,
  vendors: ["stripe"],
  fieldPaths: ["invoice.id", "invoice.subscription", "invoice.amount_paid"],
  nodes: [{ name: "Map invoice to deal", type: "n8n-nodes-base.set", vendor: "stripe", fieldPaths: ["invoice.id", "invoice.subscription", "invoice.amount_paid"] }],
  definition: { connections: { "Stripe invoice.paid": link("Map invoice to deal"), "Map invoice to deal": link("Has subscription id?") } },
};

test("a failed n8n execution becomes a Run keyed on its execution id", () => {
  const run = RunSchema.parse(toRun(exec, wf));
  assert.equal(run._id, "run-n8n-6214");
  assert.equal(run.workflowId, "wf-acme-n8n-send-invoice");
  assert.equal(run.vendorApiVersion, "2025-03-31.basil");
  assert.deepEqual(run.error, exec.error);
  const map = run.steps.find((s) => s.node === "Map invoice to deal")!;
  assert.deepEqual([map.input, map.output], [[basilEvent], [mapped]]);
  assert.equal(run.steps.find((s) => s.node === "Fail: no subscription id")!.error, exec.error!.message);
});

test("the Failure names the vendor field the payload no longer has", () => {
  const failure = FailureSchema.parse(toFailure(toRun(exec, wf), wf));
  assert.equal(failure._id, "failure-n8n-6214");
  assert.equal(failure.runId, "run-n8n-6214");
  assert.equal(failure.fieldPath, "invoice.subscription");
  assert.equal(failure.vendor, "stripe");
  assert.equal(failure.message, "Renewal deal has no subscription id (invoice in_demo_0042)");
  assert.equal(toFailure(toRun({ ...exec, status: "success", error: undefined } as N8nExecution, wf), wf), undefined);
});

test("missingFieldPath looks through event and webhook envelopes", () => {
  assert.equal(missingFieldPath(["invoice.id", "invoice.subscription"], [{ data: { object: { id: "in_1" } } }]), "invoice.subscription");
  assert.equal(missingFieldPath(["invoice.subscription"], [{ subscription: "sub_1" }]), undefined);
  assert.equal(missingFieldPath(["invoice.subscription"], []), undefined);
});

test("the run and the failure carry the workflow's workspace (#291)", () => {
  const stamped = { ...wf, workspaceId: "ws-a" };
  const run = RunSchema.parse(toRun(exec, stamped));
  assert.equal(run.workspaceId, "ws-a");
  assert.equal(FailureSchema.parse(toFailure(run, stamped)).workspaceId, "ws-a");
  assert.equal("workspaceId" in toRun(exec, wf), false, "an unstamped workflow stays unstamped (the demo's)");
});
