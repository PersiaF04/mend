import { test } from "node:test";
import assert from "node:assert/strict";
import { joinPath, readAccessChain, stripPrefix } from "./path.ts";
import { singular, sourceFromApp, sourceFromUrl } from "./vendors.ts";

const chain = (s: string) => joinPath(readAccessChain(s, 0).segments);

test("reads dotted, bracketed and optional access", () => {
  assert.equal(chain(".subscription }}"), "subscription");
  assert.equal(chain(`["parent"]['subscription_details'].subscription`), "parent.subscription_details.subscription");
  assert.equal(chain("?.parent?.type"), "parent.type");
  assert.equal(chain(`?.["customer_email"]`), "customer_email");
});

test("folds array indexes and drops method calls", () => {
  assert.equal(chain(".lines.data[0].price.id"), "lines.data[].price.id");
  assert.equal(chain(".customer_email.toLowerCase()"), "customer_email");
  assert.equal(chain(".lines.data.length"), "lines.data");
  assert.equal(chain("[0]"), undefined);
  assert.equal(chain(" + 1"), undefined);
});

test("reports where the chain ends", () => {
  assert.equal(readAccessChain("x.a.b + 1", 1).end, 5);
});

test("strips a webhook envelope only when present", () => {
  assert.deepEqual(stripPrefix(["data", "object", "subscription"], ["data", "object"]), ["subscription"]);
  assert.deepEqual(stripPrefix(["subscription"], ["data", "object"]), ["subscription"]);
});

test("singularises REST collection names", () => {
  assert.equal(singular("invoices"), "invoice");
  assert.equal(singular("payment_intents"), "payment_intent");
  assert.equal(singular("deliveries"), "delivery");
  assert.equal(singular("invoice"), "invoice");
});

test("infers the vendor object from a URL", () => {
  assert.deepEqual(sourceFromUrl("=https://api.stripe.com/v1/invoices/{{ $json.id }}"), {
    vendor: "stripe",
    object: "invoice",
    envelope: [],
  });
  assert.equal(sourceFromUrl("https://api.stripe.com/v1/invoices/in_1Abc")?.object, "invoice");
  assert.equal(sourceFromUrl("https://api.stripe.com/v1/payment_intents")?.object, "payment_intent");
  assert.equal(sourceFromUrl("https://api.stripe.com/v1/invoices/in_1/line_items")?.object, "line_item");
  assert.equal(sourceFromUrl("https://example.com/api/orders/42")?.vendor, "example.com");
  assert.equal(sourceFromUrl("not a url"), undefined);
});

test("infers the vendor object from an app and resource", () => {
  assert.deepEqual(sourceFromApp("stripe", "invoice.payment_failed", true), {
    vendor: "stripe",
    object: "invoice",
    envelope: ["data", "object"],
  });
  assert.equal(sourceFromApp("stripe", "GetInvoice")?.object, "invoice");
  assert.equal(sourceFromApp("Stripe", "new_invoice")?.object, "invoice");
  assert.equal(sourceFromApp("stripe", "watchPaymentIntents")?.object, "payment_intent");
  assert.equal(sourceFromApp("gmail", "send"), undefined);
});
