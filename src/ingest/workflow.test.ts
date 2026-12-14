import { test } from "node:test";
import assert from "node:assert/strict";
import { WorkflowSchema } from "../core/types.ts";
import { fromN8n, toWorkflow } from "./workflow.ts";

test("maps field reads onto nodes and the workflow's unions", () => {
  const wf = toWorkflow(
    { platform: "make", externalId: "4211", client: "Acme Gym", name: "Invoice to CRM" },
    [{ name: "1", type: "stripe:WatchEvents" }, { name: "2", type: "hubspot:CreateDeal" }, { name: "3", type: "util:SetVariable" }],
    [
      { vendor: "stripe", path: "invoice.subscription", step: "2" },
      { vendor: "stripe", path: "invoice.customer", step: "2" },
      { vendor: "hubspot", path: "deal.id", step: "3" },
    ],
  );
  assert.equal(wf._id, "wf-acme-gym-make-4211");
  assert.deepEqual(wf.vendors, ["hubspot", "stripe"]);
  assert.deepEqual(wf.fieldPaths, ["deal.id", "invoice.customer", "invoice.subscription"]);
  assert.deepEqual(wf.nodes[0], { name: "1", type: "stripe:WatchEvents", fieldPaths: [] });
  assert.deepEqual(wf.nodes[1], { name: "2", type: "hubspot:CreateDeal", vendor: "stripe", fieldPaths: ["invoice.customer", "invoice.subscription"] });
  assert.equal(wf.nodes[2]!.vendor, "hubspot");
  WorkflowSchema.parse(wf);
});

test("an n8n workflow keeps its definition and gets its reads", () => {
  const def = {
    id: "3uYBw1cQvJGTzd5G",
    name: "Send invoice",
    nodes: [
      { name: "Invoice paid", type: "n8n-nodes-base.stripeTrigger", parameters: { events: ["invoice.paid"] } },
      { name: "Map", type: "n8n-nodes-base.set", parameters: { v: "={{ $json.data.object.subscription }}" } },
    ],
    connections: { "Invoice paid": { main: [[{ node: "Map" }]] } },
  };
  const wf = fromN8n(def, "Acme Gym", 3);
  assert.equal(wf.version, 3);
  assert.equal(wf.definition, def);
  assert.deepEqual(wf.fieldPaths, ["invoice.subscription"]);
  assert.deepEqual(wf.nodes.map((n) => n.vendor), [undefined, "stripe"]);
});
