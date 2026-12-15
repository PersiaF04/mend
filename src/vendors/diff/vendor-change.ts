import { VendorChangeSchema, type VendorChange } from "../../core/types.ts";
import type { SpecChange } from "./types.ts";

export interface ChangeMeta {
  vendor: string;
  version: string;
  sourceUrl: string;
  publishedAt: Date;
  title?: string;
}

/**
 * A spec diff as the core VendorChange record the impact analysis reads: removed fields,
 * moves (also as replacements, so fixes know where the data went) and removed endpoints
 * are `removedFieldPaths`; type, requiredness and enum changes are `changedFieldPaths`.
 */
export function toVendorChange(changes: SpecChange[], meta: ChangeMeta): VendorChange {
  const removed = changes.filter((c) => c.kind === "field-removed" || c.kind === "field-moved" || c.kind === "endpoint-removed").map((c) => c.fieldPath);
  const changed = [...new Set(changes.filter((c) => !removed.includes(c.fieldPath)).map((c) => c.fieldPath))];
  const moves = changes.filter((c) => c.kind === "field-moved");
  return VendorChangeSchema.parse({
    _id: `chg-${meta.vendor}-${meta.version}`.toLowerCase().replace(/[^a-z0-9.-]+/g, "-"),
    vendor: meta.vendor,
    version: meta.version,
    title: meta.title ?? (`${meta.vendor} ${meta.version}: ` + [`${removed.length} removed or moved`, `${changed.length} changed`].join(", ")),
    removedFieldPaths: removed,
    changedFieldPaths: changed,
    replacements: moves.map((c) => ({ from: c.fieldPath, to: c.after!, note: "moved (OpenAPI spec diff)" })),
    sourceUrl: meta.sourceUrl,
    publishedAt: meta.publishedAt,
    memory: "semantic",
  });
}
