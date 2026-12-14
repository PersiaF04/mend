import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { shopifyRestGraphql } from "../../src/vendors/records/shopify-rest-graphql.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);

test("registers shopify-rest-graphql in the vendor registry on import", () => {
  const registered = changeFor("shopify-rest-graphql");
  assert.equal(registered, shopifyRestGraphql);
  assert.ok(allChanges().includes(shopifyRestGraphql));
});

test("records verified Shopify REST-to-GraphQL dates and canonical docs URL", () => {
  assert.equal(shopifyRestGraphql.vendor, "Shopify");
  assert.equal(shopifyRestGraphql.announcedAt, "2024-10-01");
  assert.equal(shopifyRestGraphql.effectiveAt, "2025-04-01");
  assert.match(shopifyRestGraphql.announcedAt, ISO_DATE);
  assert.match(shopifyRestGraphql.effectiveAt, ISO_DATE);
  assert.ok(shopifyRestGraphql.announcedAt < shopifyRestGraphql.effectiveAt);

  const url = new URL(shopifyRestGraphql.changelogUrl);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "shopify.dev");
  assert.equal(url.pathname, "/docs/api/admin-rest");
});

test("maps REST Admin API endpoints and fields to GraphQL Admin API equivalents", () => {
  const byFrom = new Map(shopifyRestGraphql.replacements.map((r) => [r.from, r]));

  assert.equal(
    byFrom.get("POST /admin/api/{version}/products.json")?.to,
    "POST /admin/api/{version}/graphql.json (productCreate)",
  );
  assert.equal(
    byFrom.get("POST /admin/api/{version}/products/{product_id}/variants.json")?.to,
    "POST /admin/api/{version}/graphql.json (productVariantsBulkCreate)",
  );
  assert.equal(byFrom.get("product.body_html")?.to, "product.descriptionHtml");
  assert.equal(byFrom.get("product.body_html")?.kind, "rename");
  assert.equal(byFrom.get("product.images")?.to, "product.media");
  assert.equal(byFrom.get("product.id")?.kind, "type-change");

  for (const replacement of shopifyRestGraphql.replacements) {
    assert.ok(replacement.from.length > 0);
    assert.ok(VALID_KINDS.has(replacement.kind));
  }
});

test("covers all three automation platforms", () => {
  assert.deepEqual(shopifyRestGraphql.platforms, ["n8n", "make", "zapier"]);
});
