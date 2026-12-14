import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

const replacements: FieldReplacement[] = [
  {
    from: "GET /admin/api/{version}/products.json",
    to: "POST /admin/api/{version}/graphql.json (products)",
    kind: "move",
    guard: "Use GraphQL cursor pagination (first/after) and explicit field selection",
  },
  {
    from: "POST /admin/api/{version}/products.json",
    to: "POST /admin/api/{version}/graphql.json (productCreate)",
    kind: "move",
    guard: "Use productCreate (or productSet for declarative sync); REST Product endpoints deprecated in 2024-04",
  },
  {
    from: "PUT /admin/api/{version}/products/{product_id}.json",
    to: "POST /admin/api/{version}/graphql.json (productUpdate)",
    kind: "move",
    guard: "Pass a GraphQL Global ID (gid://shopify/Product/{id}) instead of numeric REST product_id",
  },
  {
    from: "POST /admin/api/{version}/products/{product_id}/variants.json",
    to: "POST /admin/api/{version}/graphql.json (productVariantsBulkCreate)",
    kind: "move",
    guard: "Pass productId GID and variants array; supports up to 2,048 variants per product",
  },
  {
    from: "PUT /admin/api/{version}/variants/{variant_id}.json",
    to: "POST /admin/api/{version}/graphql.json (productVariantsBulkUpdate)",
    kind: "move",
    guard: "Pass productId GID and variant GIDs; update inventory via Inventory Level mutations",
  },
  {
    from: "product.body_html",
    to: "product.descriptionHtml",
    kind: "rename",
  },
  {
    from: "product.images",
    to: "product.media",
    kind: "move",
    guard: "Read GraphQL Media connection nodes instead of the REST product.images array",
  },
  {
    from: "product.id",
    to: "product.id (gid://shopify/Product/{id})",
    kind: "type-change",
    guard: "Convert numeric int64 REST IDs to Shopify Global IDs (gid://shopify/{Resource}/{id})",
  },
];

/**
 * Shopify REST Admin API legacy announcement (2024-10-01) and mandatory GraphQL
 * Admin API requirement for new public apps (2025-04-01; Product APIs 2025-02-01).
 */
export const shopifyRestGraphql: VendorChangeRecord = {
  id: "shopify-rest-graphql",
  vendor: "Shopify",
  title: "Shopify REST Admin API legacy status (migrate to GraphQL Admin API)",
  announcedAt: "2024-10-01",
  effectiveAt: "2025-04-01",
  changelogUrl: "https://shopify.dev/docs/api/admin-rest",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(shopifyRestGraphql);
