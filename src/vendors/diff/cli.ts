/**
 * npm run vendors:diff -- old.json new.json [--vendor stripe] [--version 2025-03-31.basil] [--source https://…]
 * Prints the breaking changes between two OpenAPI specs as a core VendorChange (JSON).
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { diffSpecs } from "./diff.ts";
import type { OpenApiSpec } from "./types.ts";
import { toVendorChange } from "./vendor-change.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { vendor: { type: "string" }, version: { type: "string" }, source: { type: "string" } } });
if (positionals.length !== 2) {
  console.error("usage: npm run vendors:diff -- old.json new.json [--vendor name] [--version v] [--source url]");
  process.exit(2);
}
const [before, after] = positionals.map((f) => JSON.parse(readFileSync(f, "utf8")) as OpenApiSpec);
const changes = diffSpecs(before!, after!);
const change = toVendorChange(changes, {
  vendor: values.vendor ?? after!.info?.title?.split(" ")[0]?.toLowerCase() ?? "vendor",
  version: values.version ?? after!.info?.version ?? "next",
  sourceUrl: values.source ?? "https://example.com/changelog",
  publishedAt: new Date(),
});
console.log(JSON.stringify({ changes, vendorChange: change }, null, 2));
