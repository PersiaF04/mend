import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeN8n, FakeSlack } from "./fakes.ts";

const wf = { id: "12", name: "Send invoice", active: true, nodes: [], connections: {} };

test("FakeN8n lists, filters, runs pinned data and records updates", async () => {
  const n8n = new FakeN8n([wf], [
    { id: "1", workflowId: "12", status: "error", startedAt: "2026-12-15T10:00:00Z", runData: {}, error: { node: "Lookup member", message: "boom" } },
    { id: "2", workflowId: "12", status: "success", startedAt: "2026-12-14T10:00:00Z", runData: {} },
  ]);
  assert.equal((await n8n.listWorkflows()).length, 1);
  assert.deepEqual((await n8n.listExecutions({ status: "error" })).map((e) => e.id), ["1"]);
  const exec = await n8n.runWithPinnedData(wf, { "Stripe Trigger": [{ id: "in_1" }] });
  assert.equal(exec.status, "success");
  assert.deepEqual(exec.runData["Stripe Trigger"], [{ id: "in_1" }]);
  await n8n.updateWorkflow("12", { ...wf, name: "patched" });
  assert.equal((await n8n.getWorkflow("12")).name, "patched");
  await assert.rejects(n8n.getWorkflow("nope"));
});

test("FakeSlack delivers Approve to handlers", async () => {
  const slack = new FakeSlack();
  const seen: string[] = [];
  slack.onApprove((e) => { seen.push(`${e.fixId}:${e.by}`); });
  const { ts } = await slack.postApprovalRequest({ fixId: "fix-1", proofId: "proof-1", title: "t", summary: "s", before: "a", after: "b" });
  await slack.approve(ts, "Persia");
  assert.deepEqual(seen, ["fix-1:Persia"]);
});
