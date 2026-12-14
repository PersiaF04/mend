/** A vendor object a workflow step outputs, e.g. Stripe's `invoice`. */
export interface VendorSource {
  vendor: string;
  /** The vendor object name, e.g. `invoice`; empty when unknown. */
  object: string;
  /** Path segments wrapping the object in the step's output (webhook envelopes). */
  envelope: string[];
  /** Only reads under the envelope count (a generic webhook carries headers and query too). */
  strict?: boolean;
}

/** Known vendors: one row each, so adding a vendor is one line. */
const VENDORS = [
  {
    vendor: "stripe",
    hosts: ["api.stripe.com"],
    apps: ["stripe"],
    eventEnvelope: ["data", "object"],
    objects: ["invoice", "subscription", "customer", "charge", "payment_intent", "refund", "payout", "price", "product"],
  },
  { vendor: "hubspot", hosts: ["api.hubapi.com"], apps: ["hubspot"], eventEnvelope: [], objects: [] },
  { vendor: "shopify", hosts: ["myshopify.com"], apps: ["shopify"], eventEnvelope: [], objects: [] },
] as const;

function byApp(name: string) {
  const n = name.toLowerCase();
  return VENDORS.find((v) => v.apps.some((a) => n === a || n.startsWith(a)));
}

/** `invoices` → `invoice`, `payment_intents` → `payment_intent`. */
export function singular(word: string): string {
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("ses")) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

const ID_LIKE = /^(?:\{.*\}|\d+|[a-z]{2,6}_(?=[a-z]*[A-Z0-9])[A-Za-z0-9]+|=.*|.*\{\{.*)$/;

/** Infers the vendor object from a REST URL: `https://api.stripe.com/v1/invoices/in_1` → invoice. */
export function sourceFromUrl(url: string): VendorSource | undefined {
  const m = /^=?\s*https?:\/\/([^/?#]+)([^?#]*)/.exec(url);
  if (!m) return undefined;
  const host = m[1]!.toLowerCase();
  const row = VENDORS.find((v) => v.hosts.some((h) => host === h || host.endsWith(`.${h}`)));
  const parts = m[2]!.split("/").filter((p) => p && !/^v\d+$/.test(p) && !ID_LIKE.test(p));
  const last = parts.at(-1);
  return { vendor: row?.vendor ?? host, object: last ? singular(last) : "", envelope: [] };
}

/**
 * Infers the vendor object from an app name plus a resource or event name:
 * (`stripe`, `invoice`), (`stripe`, `invoice.payment_failed`), (`stripe:GetInvoice`).
 */
export function sourceFromApp(app: string, resource = "", isEvent = false): VendorSource | undefined {
  const row = byApp(app);
  if (!row) return undefined;
  const object = resource.includes(".")
    ? resource.split(".")[0]!
    : singular(resource.replace(/^(?:get|watch|list|new|create|update|search|find)_?/i, "").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase());
  return { vendor: row.vendor, object, envelope: isEvent ? [...row.eventEnvelope] : [] };
}

/**
 * A generic webhook receiving vendor events: n8n puts the request body under `body`,
 * and Stripe-style events wrap the object in `data.object`. The vendor comes from a
 * name in the hint (node name, webhook path), else the one vendor with that envelope;
 * the object comes from an object name in the hint, e.g. `acme-invoice` gives invoice.
 */
export function sourceFromWebhook(hint: string): VendorSource {
  const h = hint.toLowerCase();
  const withEnvelope = VENDORS.filter((v) => v.eventEnvelope.length > 0);
  const row = withEnvelope.find((v) => v.apps.some((a) => h.includes(a))) ?? withEnvelope[0]!;
  const object = row.objects.find((o) => h.replace(/[-\s]/g, "_").includes(o)) ?? "";
  return { vendor: row.vendor, object, envelope: ["body", ...row.eventEnvelope], strict: true };
}
