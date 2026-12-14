import { test } from "node:test";
import assert from "node:assert/strict";
import type { VendorChange } from "../core/types.ts";
import { evalN8n } from "../proof/n8n.ts";
import { rewriteDefinition, rewriteExpression } from "./rewrite.ts";

const basil = {
  replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }],
} as VendorChange;
const sub = { data: { object: { parent: { type: "subscription_details", subscription_details: { subscription: "sub_1" } } } } };
const oneOff = { data: { object: { parent: null } } };

test("naive fix is a rename", () => {
  assert.equal(rewriteExpression("={{ $json.data.object.subscription }}", basil, "naive"), "={{ $json.data.object.parent.subscription_details.subscription }}");
});

test("structural fix checks parent.type and works on both invoice kinds", () => {
  const after = rewriteExpression("={{ $json.data.object.subscription }}", basil, "structural");
  assert.equal(evalN8n(after, sub), "sub_1");
  assert.equal(evalN8n(after, oneOff), null);
  assert.throws(() => evalN8n(rewriteExpression("={{ $json.data.object.subscription }}", basil, "naive"), oneOff));
});

test("leaves look-alike fields and other text alone", () => {
  for (const text of ["={{ $json.subscription_details }}", "={{ $json.subscriptions }}", "subscription", "={{ $json.total }}"]) {
    assert.equal(rewriteExpression(text, basil, "structural"), text);
  }
  assert.equal(rewriteExpression("={{ $('Stripe').item.json.subscription }}", basil, "naive"), "={{ $('Stripe').item.json.parent.subscription_details.subscription }}");
});

test("rewriteDefinition patches the node that reads the field", () => {
  const wf = { nodes: [
    { name: "Stripe Trigger", parameters: { events: ["invoice.paid"] } },
    { name: "Create deal", parameters: { fields: { sub: "={{ $json.data.object.subscription }}", amount: "={{ $json.data.object.total }}" } } },
  ] };
  const { definition, patches } = rewriteDefinition(wf, basil, "naive");
  assert.equal(patches.length, 1);
  assert.equal(patches[0]!.node, "Create deal");
  assert.equal((definition as typeof wf).nodes[1]!.parameters.fields!.amount, "={{ $json.data.object.total }}");
  assert.equal(wf.nodes[1]!.parameters.fields!.sub, "={{ $json.data.object.subscription }}", "input is not mutated");
});
