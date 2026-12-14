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
