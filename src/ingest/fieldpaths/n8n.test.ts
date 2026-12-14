import { test } from "node:test";
import assert from "node:assert/strict";
import { extractN8nFieldPaths, type N8nWorkflowShape } from "./n8n.ts";

const link = (...names: string[]) => ({ main: [names.map((node) => ({ node }))] });

/** The demo's "send invoice" workflow: trigger → fetch invoice → IF → email, plus a code step. */
const sendInvoice: N8nWorkflowShape = {
  nodes: [
    { name: "Invoice finalized", type: "n8n-nodes-base.stripeTrigger", parameters: { events: ["invoice.finalized"] } },
    {
      name: "Get invoice",
      type: "n8n-nodes-base.httpRequest",
      parameters: { url: "=https://api.stripe.com/v1/invoices/{{ $json.data.object.id }}" },
    },
    { name: "Has subscription?", type: "n8n-nodes-base.if", parameters: { conditions: { string: [{ value1: "={{ $json.subscription }}" }] } } },
    {
      name: "Send email",
      type: "n8n-nodes-base.gmail",
      parameters: {
        sendTo: "={{ $('Get invoice').item.json.customer_email.toLowerCase() }}",
        message: "=Plan {{ $json.subscription }}, first line {{ $json.lines.data[0].price.id }}",
        subject: "Your invoice",
      },
    },
    {
      name: "Tag customer",
      type: "n8n-nodes-base.code",
      parameters: {
        jsCode: "for (const item of $input.all()) { item.json.sub = item.json.parent?.subscription_details?.subscription; }\nreturn $input.all();",
      },
    },
    { name: "Notify", type: "n8n-nodes-base.slack", parameters: { text: `={{ $node["Invoice finalized"].json.data.object.customer }}` } },
  ],
  connections: {
    "Invoice finalized": link("Get invoice", "Notify"),
    "Get invoice": link("Has subscription?"),
    "Has subscription?": { main: [[{ node: "Send email" }], [{ node: "Tag customer" }]] },
  },
};

const paths = (wf: N8nWorkflowShape) =>
  extractN8nFieldPaths(wf).map((r) => `${r.vendor}:${r.path}@${r.step}`).sort();

test("finds every Stripe field the send-invoice workflow reads", () => {
  assert.deepEqual(paths(sendInvoice), [
    "stripe:invoice.customer@Notify",
    "stripe:invoice.customer_email@Send email",
    "stripe:invoice.id@Get invoice",
    "stripe:invoice.lines.data[].price.id@Send email",
    "stripe:invoice.parent.subscription_details.subscription@Tag customer",
    "stripe:invoice.subscription@Has subscription?",
    "stripe:invoice.subscription@Send email",
  ]);
});

test("ignores fields that do not come from a vendor step", () => {
  const wf: N8nWorkflowShape = {
    nodes: [
      { name: "Webhook", type: "n8n-nodes-base.webhook", parameters: {} },
      { name: "Set", type: "n8n-nodes-base.set", parameters: { value: "={{ $json.body.email }}" } },
      { name: "After set", type: "n8n-nodes-base.slack", parameters: { text: "={{ $json.subscription }}" } },
      { name: "Plain", type: "n8n-nodes-base.slack", parameters: { text: "$json.subscription is literal text" } },
    ],
    connections: { Webhook: link("Set"), Set: link("After set") },
  };
  assert.deepEqual(paths(wf), []);
});

test("reads $input and $items forms and survives cycles", () => {
  const wf: N8nWorkflowShape = {
    nodes: [
      { name: "Stripe", type: "n8n-nodes-base.stripe", parameters: { resource: "customer" } },
      { name: "Loop", type: "n8n-nodes-base.splitInBatches", parameters: {} },
      { name: "Use", type: "n8n-nodes-base.noOp", parameters: { a: "={{ $input.first().json.email }}", b: `={{ $items("Stripe")[0].json["address"]["city"] }}` } },
    ],
    connections: { Stripe: link("Loop"), Loop: link("Use"), Use: link("Loop") },
  };
  assert.deepEqual(paths(wf), ["stripe:customer.address.city@Use", "stripe:customer.email@Use"]);
});

test("reads Stripe events posted to a generic webhook (the live demo workflow)", () => {
  const wf: N8nWorkflowShape = {
    nodes: [
      { name: "Stripe invoice.paid", type: "n8n-nodes-base.webhook", parameters: { path: "mend-demo-acme-invoice" } },
      {
        name: "Map invoice to deal",
        type: "n8n-nodes-base.set",
        parameters: {
          assignments: {
            assignments: [
              { name: "subscription_id", value: "={{ $json.body.data.object.subscription }}" },
              { name: "ua", value: "={{ $json.headers['user-agent'] }}" },
            ],
          },
        },
      },
      { name: "Has subscription id?", type: "n8n-nodes-base.if", parameters: { value: "={{ $json.subscription_id }}" } },
    ],
    connections: { "Stripe invoice.paid": link("Map invoice to deal"), "Map invoice to deal": link("Has subscription id?") },
  };
  assert.deepEqual(paths(wf), ["stripe:invoice.subscription@Map invoice to deal"]);
});
