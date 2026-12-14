import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { endpointOf, n8nDeps, type N8nDef } from "./n8n.ts";

const load = (p: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/${p}`, import.meta.url), "utf8")) as N8nDef;
const at = (def: N8nDef, fieldPath: string) => n8nDeps(def).filter((d) => d.fieldPath === fieldPath);

test("demo workflow: the Set node reads invoice.subscription from the Stripe webhook", () => {
  const [dep, ...rest] = at(load("n8n/workflow-3uYBw1cQvJGTzd5G.json"), "invoice.subscription");
  assert.equal(rest.length, 0);
  assert.deepEqual(dep, {
    vendor: "stripe", source: "invoice.paid", nodeId: "a2", nodeName: "Map invoice to deal",
    fieldPath: "invoice.subscription", expr: "$json.body.data.object.subscription",
  });
});

test("fixtures/real: Stripe trigger reads keep the trigger node's event and the Set node's id", () => {
  const [dep] = at(load("real/stripe-invoice-renewal-sync.json"), "invoice.subscription");
  assert.deepEqual(dep && { ...dep }, {
    vendor: "stripe", source: "invoice.paid", nodeId: "n2", nodeName: "Map Renewal Fields",
    fieldPath: "invoice.subscription", expr: "$json.data.object.subscription",
  });
  assert.deepEqual(n8nDeps(load("real/stripe-payment-receipt-slack.json")).map((d) => d.fieldPath).sort(), ["charge.amount", "charge.id"]);
  assert.equal(at(load("real/stripe-payment-receipt-slack.json"), "invoice.subscription").length, 0);
});

test("fixtures/real: non-Stripe workflows give their own vendor, never Stripe", () => {
  for (const f of ["hubspot-deal-slack-alert.json", "shopify-order-google-sheets.json"]) {
    assert.ok(n8nDeps(load(`real/${f}`)).every((d) => d.vendor !== "stripe"), f);
  }
});

test("an HTTP node: reads after it point at its endpoint; IF passes through; writes are skipped", () => {
  const def: N8nDef = {
    nodes: [
      { id: "h", name: "Get invoice", type: "n8n-nodes-base.httpRequest", parameters: { url: "=https://api.stripe.com/v1/invoices/{{ $json.id }}" } },
      { id: "i", name: "Has sub?", type: "n8n-nodes-base.if", parameters: { v: "={{ $json.subscription }}" } },
      { id: "c", name: "Code", type: "n8n-nodes-base.code", parameters: { jsCode: "item.json.x = 1; return $('Get invoice').first().json.lines.data[0].price;" } },
    ],
    connections: { "Get invoice": { main: [[{ node: "Has sub?" }]] }, "Has sub?": { main: [[{ node: "Code" }]] } },
  };
  assert.deepEqual(n8nDeps(def).map(({ nodeId, source, fieldPath, expr }) => [nodeId, source, fieldPath, expr]), [
    ["i", "GET /v1/invoices/{id}", "invoice.subscription", "$json.subscription"],
    ["c", "GET /v1/invoices/{id}", "invoice.lines.data[].price", "$('Get invoice').first().json.lines.data[0].price"],
  ]);
});

test("endpointOf drops host, query and expressions", () => {
  assert.equal(endpointOf("post", "=https://api.hubapi.com/crm/v3/objects/deals/{{ $json.id }}?a=1"), "POST /crm/v3/objects/deals/{id}");
  assert.equal(endpointOf(undefined, "https://api.stripe.com"), "GET /");
});
