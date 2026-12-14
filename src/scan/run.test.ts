import { test } from "node:test";
import assert from "node:assert/strict";
import { BASIL } from "../core/fixtures-runs.ts";
import { workflows } from "../core/fixtures.ts";
import type { Impact, Workflow } from "../core/types.ts";
import { runScan, safeError, type ScanRepo } from "./run.ts";
import type { WorkflowSource } from "./sources.ts";
import { ScanSchema, type Scan } from "./types.ts";

function memRepo(opts: { failSave?: boolean } = {}) {
  const doc: Partial<Scan> = { stages: [] };
  const saved = { wfs: [] as Workflow[], sample: false, impacts: [] as Impact[] };
  const repo: ScanRepo = {
    async update(_id, patch, stage) {
      Object.assign(doc, patch);
      if (stage) doc.stages!.push({ ...stage, at: new Date() });
    },
    async saveWorkflows(wfs, sample) {
      if (opts.failSave) throw new Error("connection reset by Atlas");
      Object.assign(saved, { wfs, sample });
    },
    changes: async () => [BASIL],
    async saveImpacts(impacts) {
      saved.impacts = impacts;
    },
  };
  return { doc, saved, repo };
}
const sampleOf = (client: string): WorkflowSource => ({ kind: "sample", list: async () => workflows().filter((w) => w.client === client).map((w) => ({ ...w, workspaceId: "ws-a" })) });

test("a sample scan flags the Basil-affected workflows, worst first, and records each stage", async () => {
  const { doc, saved, repo } = memRepo();
  await runScan("scan-c1", "ws-a", sampleOf("Acme Gym"), repo);
  assert.equal(doc.status, "done");
  assert.deepEqual(doc.stages!.map((s) => s.stage), ["listing", "analyzing", "done"]);
  assert.equal(saved.sample, true);
  assert.equal(doc.counts?.changes, 1);
  assert.equal(doc.counts?.atRisk, 3); // Acme Gym: send invoice (n8n), renewal reminder (make), churn alert (zapier)
  assert.ok(doc.atRisk!.some((r) => r.workflowId === "wf-acme-n8n-send-invoice" && r.fieldPaths.includes("invoice.subscription")));
  assert.ok(saved.impacts.every((i) => i.workspaceId === "ws-a"));
  assert.match(doc.stages!.at(-1)!.message, /^3 workflows will break$/);
  assert.equal(typeof doc.ms, "number");
  ScanSchema.pick({ status: true, counts: true, atRisk: true, stages: true }).parse(doc);
});

test("Basil leaves already migrated Kite workflows out of the review count", async () => {
test("hand-fixed workflows read a path Basil added, so they are neither at risk nor for review", async () => {
  const { doc, repo } = memRepo();
  await runScan("scan-kite-basil", "ws-a", sampleOf("Kite SaaS"), repo);
  assert.equal(doc.status, "done");
  assert.equal(doc.counts?.atRisk, 2);
  assert.equal(doc.counts?.review, 0);
});

test("a change to invoice.parent counts migrated workflows for review only", async () => {
  const { doc, repo } = memRepo();
  // Basil introduced invoice.parent. Model a separate change that also modifies it.
  repo.changes = async () => [{ ...BASIL, _id: "change-parent", changedFieldPaths: ["invoice.parent"] }];
  await runScan("scan-c2", "ws-a", sampleOf("Kite SaaS"), repo);
  assert.deepEqual(doc.atRisk!.map((r) => r.name).sort(), ["MRR to Google Sheets", "Seat change to HubSpot"]);
  assert.equal(doc.counts?.review, 0);
});

test("a rejected key ends in error with plain words, never the platform's body", async () => {
  const { doc, repo } = memRepo();
  const bad: WorkflowSource = { kind: "n8n", list: async () => { throw new Error('n8n GET /api/v1/workflows failed: 401 {"secret":"x"}'); } };
  await runScan("scan-c3", "ws-a", bad, repo);
  assert.equal(doc.status, "error");
  assert.equal(doc.error, "The platform rejected the API key. Check the connection and try again.");
  assert.deepEqual(doc.stages!.map((s) => s.stage), ["listing", "error"]);
  assert.match(safeError(new Error("make GET /x failed: 500 boom")), /answered 500/);
  assert.match(safeError(new TypeError("fetch failed")), /Couldn't list workflows/);
});

test("an internal failure is written to the scan, not thrown", async () => {
  const { doc, repo } = memRepo({ failSave: true });
  await runScan("scan-c4", "ws-a", sampleOf("Acme Gym"), repo);
  assert.equal(doc.status, "error");
  assert.equal(doc.error, "The scan failed. Try again.");
});
