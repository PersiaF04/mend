import { test } from "node:test";
import assert from "node:assert/strict";
import { VendorChangeSchema, WorkflowSchema, type Workflow } from "../core/types.ts";
import { fieldPathFilter, matchImpacts, touches } from "./match.ts";

const change = VendorChangeSchema.parse({
  _id: "chg-basil",
  vendor: "stripe",
  version: "2025-03-31.basil",
  title: "Basil",
  removedFieldPaths: ["invoice.subscription"],
  changedFieldPaths: ["invoice.amount_paid"],
  sourceUrl: "https://docs.stripe.com/changelog/basil",
  publishedAt: "2025-03-31",
});

const wf = (id: string, nodes: Workflow["nodes"], vendors = ["stripe"]): Workflow =>
  WorkflowSchema.parse({
    _id: id, platform: "n8n", externalId: id, client: `client-${id}`, name: id, version: 1, vendors,
    fieldPaths: nodes.flatMap((n) => n.fieldPaths), nodes,
  });

test("touches matches a path or anything nested under it", () => {
  assert.ok(touches("invoice.subscription", "invoice.subscription"));
  assert.ok(touches("invoice.subscription.id", "invoice.subscription"));
  assert.ok(!touches("invoice.subscription_details", "invoice.subscription"));
});

test("ranks raw HTTP/webhook reads of removed fields highest", () => {
  const impacts = matchImpacts(change, [
    wf("a", [{ name: "Stripe", type: "n8n-nodes-base.stripe", vendor: "stripe", fieldPaths: ["invoice.amount_paid"] }]),
    wf("b", [{ name: "Hook", type: "n8n-nodes-base.webhook", vendor: "stripe", fieldPaths: ["invoice.subscription.id"] }]),
    wf("c", [{ name: "Stripe", type: "stripe:watchEvents", vendor: "stripe", fieldPaths: ["invoice.subscription"] }]),
    wf("d", [{ name: "Hook", type: "n8n-nodes-base.webhook", fieldPaths: ["invoice.subscription"] }], ["hubspot"]),
    wf("e", [{ name: "Mail", type: "n8n-nodes-base.emailSend", fieldPaths: [] }]),
  ]);
  assert.deepEqual(
    impacts.map((i) => [i.workflowId, i.severity]),
    [["b", "high"], ["c", "medium"], ["a", "low"]],
  );
  assert.equal(impacts[0]?._id, "imp-chg-basil-b-Hook-invoice.subscription.id");
});

test("fieldPathFilter pre-filters by vendor and path prefix", () => {
  const f = fieldPathFilter(change);
  assert.equal(f.vendors, "stripe");
  const re = f.fieldPaths.$in.find((p): p is RegExp => p instanceof RegExp)!;
  assert.ok(re.test("invoice.subscription.id") && !re.test("invoiceXsubscription.id"));
});

test("each impact carries its workflow's workspace (#291)", () => {
  const nodes = [{ name: "Set", type: "set", vendor: "stripe", fieldPaths: ["invoice.subscription"] }];
  const [a, b] = matchImpacts(change, [{ ...wf("a", nodes), workspaceId: "ws-a" }, wf("b", nodes)]);
  assert.equal(a!.workspaceId, "ws-a");
  assert.equal("workspaceId" in b!, false);
});
