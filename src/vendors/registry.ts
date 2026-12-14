import type { VendorChangeRecord } from "./types.ts";

/** Every registered vendor change, keyed by record id. */
const records = new Map<string, VendorChangeRecord>();

export function registerChange(record: VendorChangeRecord): void {
  records.set(record.id, record);
}

export function changeFor(id: string): VendorChangeRecord | undefined {
  return records.get(id);
}

export function allChanges(): VendorChangeRecord[] {
  return [...records.values()];
}
