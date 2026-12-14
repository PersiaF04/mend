import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { stripeBasilRecord } from "../../src/vendors/records/stripe-basil.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

test("stripe-basil record has expected id and registers itself", () => {
  assert.equal(stripeBasilRecord.id, "stripe-basil-invoice-subscription");
  assert.equal(stripeBasilRecord.vendor, "Stripe");
  assert.equal(changeFor(stripeBasilRecord.id), stripeBasilRecord);
  assert.ok(allChanges().includes(stripeBasilRecord));
});

test("stripe-basil record uses valid ISO dates and an https Stripe changelog URL", () => {
  assert.match(stripeBasilRecord.announcedAt, ISO_DATE);
  assert.match(stripeBasilRecord.effectiveAt, ISO_DATE);
  assert.ok(!Number.isNaN(Date.parse(stripeBasilRecord.announcedAt)));
  assert.ok(!Number.isNaN(Date.parse(stripeBasilRecord.effectiveAt)));

  const parsed = new URL(stripeBasilRecord.changelogUrl);
  assert.equal(parsed.protocol, "https:");
  assert.equal(parsed.hostname, "docs.stripe.com");
  assert.ok(parsed.pathname.startsWith("/changelog/basil/"));
});

test("stripe-basil record moves invoice.subscription with an invoice.parent.type guard", () => {
  // #298 added the sibling Basil move (subscription.current_period_end); the invoice one leads.
  assert.deepEqual(stripeBasilRecord.replacements.map((r) => r.from), ["invoice.subscription", "subscription.current_period_end"]);
  const [replacement] = stripeBasilRecord.replacements;
  assert.equal(replacement.from, "invoice.subscription");
  assert.equal(
    replacement.to,
    "invoice.parent.subscription_details.subscription",
  );
  assert.equal(replacement.kind, "move");
  assert.equal(typeof replacement.guard, "string");
  assert.ok(replacement.guard.length > 0);
  assert.match(replacement.guard, /invoice\.parent\.type/);
  assert.deepEqual(stripeBasilRecord.platforms, ["n8n", "make", "zapier"]);
});
