/**
 * The demo storyline over HTTP, in stage order. Step 1 uses lane 8's routes on main
 * (src/server/app.ts); the rest are proposed and stay pending until they answer.
 */
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { api, Pending, step, writeStatusAfterRun } from "./harness.ts";

writeStatusAfterRun();

const CHANGE = process.env.E2E_CHANGE_ID ?? "chg-stripe-basil";
const WORKFLOW = process.env.E2E_WORKFLOW_ID ?? "wf-acme-n8n-send-invoice";
const ctx: { proofId?: string; fixId?: string } = {};
/** Approving and injecting a break are guarded by the shared trigger token, like shipping. */
const guarded = (): Record<string, string> => (process.env.MEND_TRIGGER_TOKEN ? { authorization: `Bearer ${process.env.MEND_TRIGGER_TOKEN}` } : {});
const distinct = (xs: any[], key: string) => new Set(xs.map((x) => x[key])).size;

/** Polls until `ok` holds: change streams and search indexes lag behind writes. */
async function until<T>(get: () => Promise<T>, ok: (v: T) => boolean, ms = 30_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await get();
    if (ok(v) || Date.now() > end) return v;
    await sleep(1000);
  }
}

step("Ship the Basil change: 7 workflows flagged across 3 clients and 3 platforms", [{ lane: 7, path: "src/demo" }], async () => {
  const token = process.env.MEND_TRIGGER_TOKEN;
  if (!token) throw new Pending("pending: lane 8 (MEND_TRIGGER_TOKEN not set for POST /api/changes)");
  const change = { _id: CHANGE, vendor: "stripe", version: "2025-03-31.basil" };
  await api("POST", "/api/changes", 8, change, { authorization: `Bearer ${token}` });
  const impacts = await until(
    async () => (await api<any[]>("GET", "/api/impacts", 8)).filter((i) => i.changeId === CHANGE),
    (r) => distinct(r, "workflowId") >= 7,
  );
  assert.equal(distinct(impacts, "workflowId"), 7, "workflows flagged");
  assert.equal(distinct(impacts, "client"), 3, "clients");
  assert.equal(distinct(impacts, "platform"), 3, "platforms");
});

step("Hybrid search returns the prior Stripe fix first, with score details", [{ lane: 2, path: "src/memory" }], async () => {
  const { results } = await api<{ results: any[] }>("GET", "/api/search?q=invoice.subscription", 2);
  assert.ok(results.length > 0, "no search results");
  assert.match(JSON.stringify(results[0]), /stripe/i, "first result is not the Stripe fix");
  assert.equal(typeof results[0].scoreDetails, "object", "first result has no scoreDetails");
});

step("Naive rename: 41/50 replays pass, the 9 one-off invoices go red", [{ lane: 4, path: "src/proof" }], async () => {
  const proof = await api("POST", "/api/proofs", 4, { workflowId: WORKFLOW, fix: "naive" });
  assert.equal(proof.total, 50);
  assert.equal(proof.passed, 41);
  assert.equal(proof.red.length, 9);
  for (const r of proof.red) assert.ok(r.oneOff === true || /one.?off/i.test(JSON.stringify(r)), `red run is not a one-off invoice: ${JSON.stringify(r)}`);
});

step("Structural fix: 50/50 replays pass", [{ lane: 4, path: "src/proof" }], async () => {
  const proof = await api("POST", "/api/proofs", 4, { workflowId: WORKFLOW, fix: "structural" });
  assert.equal(proof.total, 50);
  assert.equal(proof.passed, 50);
  ctx.proofId = proof._id;
});

step("Approve records an approval", [{ lane: 5, path: "src/approve" }], async () => {
  if (!ctx.proofId) throw new Pending("pending: waiting on the structural-fix step");
  const approval = await api("POST", "/api/approvals", 5, { proofId: ctx.proofId, by: "e2e" }, guarded());
  assert.ok(approval._id, "approval has no _id");
  const { approvals } = await api<{ approvals: any[] }>("GET", "/api/approvals", 5);
  assert.ok(approvals.some((a) => a._id === approval._id), "approval not recorded in approvals");
  ctx.fixId = approval.fixId;
});

step("Flywheel: the second break matches the newly remembered fix", [{ lane: 2, path: "src/memory" }, { lane: 7, path: "src/demo" }], async () => {
  if (!ctx.fixId) throw new Pending("pending: waiting on the approve step (approval.fixId)");
  const { failureId } = await api("POST", "/api/demo/second-break", 7, {}, guarded());
  const { results } = await until(
    () => api<{ results: any[] }>("GET", `/api/failures/${failureId}/matches`, 2),
    (r) => r.results[0]?._id === ctx.fixId,
  );
  assert.equal(results[0]?._id, ctx.fixId, "second break did not match the approved fix first");
});
