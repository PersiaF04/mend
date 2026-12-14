import { test } from "node:test";
import assert from "node:assert/strict";
import { extractMakeFieldPaths, extractZapierFieldPaths } from "./blueprints.ts";

const fmt = (reads: Array<{ vendor: string; path: string; step: string }>) =>
  reads.map((r) => `${r.vendor}:${r.path}@${r.step}`).sort();

test("Make: reads {{N.path}} after stripe: modules, through routers", () => {
  const reads = extractMakeFieldPaths({
    flow: [
      { id: 1, module: "stripe:watchInvoices" },
      { id: 2, module: "util:SetVariable2", mapper: { value: "{{1.subscription}}" } },
      {
        id: 3,
        module: "builtin:BasicRouter",
        routes: [
          { flow: [{ id: 4, module: "hubspotcrm:createDeal", mapper: { sub: "{{1.parent.subscription_details.subscription}}", n: "{{2.value}}" } }] },
          { flow: [{ id: 5, module: "slack:CreateMessage", mapper: { text: "Paid {{formatNumber(1.lines.data[1].amount; 2)}} by {{1.customer_email}}" } }] },
        ],
      },
    ],
  });
  assert.deepEqual(fmt(reads), [
    "stripe:invoice.customer_email@5",
    "stripe:invoice.lines.data[].amount@5",
    "stripe:invoice.parent.subscription_details.subscription@4",
    "stripe:invoice.subscription@2",
  ]);
});

test("Zapier: reads {{stepId__a__b}} after a Stripe step", () => {
  const reads = extractZapierFieldPaths({
    steps: [
      { id: "101", app: "StripeCLIAPI", action: "new_invoice" },
      { id: "102", app: "Formatter", action: "text", params: { input: "{{101__customer_email}}" } },
      { id: "103", app: "HubSpotCLIAPI", action: "create_deal", params: { sub: "{{101__subscription}}", note: "x {{102__output}}" } },
    ],
  });
  assert.deepEqual(fmt(reads), ["stripe:invoice.customer_email@102", "stripe:invoice.subscription@103"]);
});
