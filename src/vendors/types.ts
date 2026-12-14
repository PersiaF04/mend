/** A vendor API change Mend knows about: a rename, move, removal or type change
 *  that can break client automations. Records are data, not code. */
export type ChangeKind = "rename" | "move" | "remove" | "type-change";

export interface FieldReplacement {
  /** Dotted path that breaks, e.g. "invoice.subscription". */
  from: string;
  /** Replacement path or expression, e.g. "invoice.parent.subscription_details.subscription". */
  to: string | null;
  kind: ChangeKind;
  /** Guard the fix needs before reading `to`, e.g. "invoice.parent.type === 'subscription_details'". */
  guard?: string;
}

export interface VendorChangeRecord {
  /** Stable slug, e.g. "stripe-basil-invoice-subscription". */
  id: string;
  vendor: string;
  /** Human title for the impact map and reports. */
  title: string;
  /** When the vendor announced it (ISO date). */
  announcedAt: string;
  /** When the change takes effect / old behaviour stops (ISO date). */
  effectiveAt: string;
  /** Canonical vendor changelog URL — evidence for the Investigation. */
  changelogUrl: string;
  replacements: FieldReplacement[];
  /** Which platforms' workflows this can break. */
  platforms: Array<"n8n" | "make" | "zapier">;
}
