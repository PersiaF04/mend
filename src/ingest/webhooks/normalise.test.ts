import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RunSchema, WorkflowSchema, type Workflow } from "../../core/types.ts";
import { toFailure } from "../normalise.ts";
import { parseWebhook, webhookRun } from "./normalise.ts";

const workflows: Workflow[] = JSON.parse(readFileSync(new URL("../../../fixtures/workflows.json", import.meta.url), "utf8")).map((w: unknown) => WorkflowSchema.parse(w));
const wf = (platform: string) => workflows.find((w) => w.platform === platform)!;
const basil = "Cannot read properties of undefined (reading 'subscription')";

test("the n8n Error Trigger body becomes a core Run and a Failure", () => {
  const n8n = wf("n8n");
  const body = {
    execution: { id: 6214, url: "https://n8n.example/execution/6214", lastNodeExecuted: "Send invoice", error: { message: basil, node: { name: "Read subscription" } }, mode: "trigger" },
    workflow: { id: n8n.externalId, name: n8n.name },
    startedAt: "2026-12-15T20:15:00Z",
  };
  const p = parseWebhook("n8n", body);
  assert.ok(p.ok);
  assert.deepEqual(p.failure, { platform: "n8n", externalId: n8n.externalId, executionId: "6214", node: "Read subscription", message: basil, startedAt: new Date("2026-12-15T20:15:00Z") });
  const run = RunSchema.parse(webhookRun(p.failure, n8n));
  assert.equal(run._id, "run-n8n-6214");
  assert.equal(run.workflowId, n8n._id);
  assert.deepEqual(run.error, { node: "Read subscription", message: basil });
  assert.equal(toFailure(run, n8n)?._id, "failure-n8n-6214");
});

test("n8n falls back to the last node run when the error names no node", () => {
  const p = parseWebhook("n8n", { execution: { id: "7", lastNodeExecuted: "HTTP Request", error: { message: "boom" } }, workflow: { id: "x" } });
  assert.ok(p.ok && p.failure.node === "HTTP Request");
});

test("the Make recipe's body becomes a core Run with the bundle as input", () => {
  const make = wf("make");
  const p = parseWebhook("make", { scenarioId: make.externalId, executionId: "a1b2c3", startedAt: "2026-12-15T20:15:00Z", error: { module: "Stripe: Get invoice", message: basil }, bundle: { id: "in_1" } });
  assert.ok(p.ok);
  const run = RunSchema.parse(webhookRun(p.failure, make));
  assert.equal(run._id, "run-make-a1b2c3");
  assert.equal(run.platform, "make");
  assert.equal(run.client, make.client);
  assert.deepEqual(run.steps, [{ node: "Stripe: Get invoice", input: { id: "in_1" }, output: null, error: basil }]);
});

test("the Zapier recipe's body becomes a core Run, stamped on receipt when no start time is sent", () => {
  const zap = wf("zapier");
  const received = new Date("2026-12-15T20:16:00Z");
  const p = parseWebhook("zapier", { zapId: Number(zap.externalId) || zap.externalId, runId: "r-99", error: { step: "Find invoice", message: basil } });
  assert.ok(p.ok);
  const run = RunSchema.parse(webhookRun(p.failure, zap, received));
  assert.equal(run._id, "run-zapier-r-99");
  assert.equal(run.status, "error");
  assert.deepEqual(run.startedAt, received);
});

test("bad bodies are refused with readable issues, never thrown", () => {
  const bad = parseWebhook("make", { scenarioId: "1", error: { module: "", message: "x" } });
  assert.ok(!bad.ok);
  assert.ok(bad.issues.some((i) => i.startsWith("executionId")));
  assert.ok(bad.issues.some((i) => i.startsWith("error.module")));
  for (const p of ["n8n", "make", "zapier"] as const) {
    for (const body of [null, "text", [], {}]) assert.equal(parseWebhook(p, body).ok, false);
  }
});
