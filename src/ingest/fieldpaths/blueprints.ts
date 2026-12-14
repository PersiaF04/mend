import type { FieldRead } from "./n8n.ts";
import { stripPrefix } from "./path.ts";
import { sourceFromApp, type VendorSource } from "./vendors.ts";

/** A Make scenario blueprint: modules in `flow`, routers nest more flows under `routes`. */
export interface MakeModule {
  id: number;
  module: string; // e.g. "stripe:watchInvoices", "hubspotcrm:createDeal"
  label?: string;
  mapper?: unknown;
  parameters?: unknown;
  routes?: Array<{ flow: MakeModule[] }>;
}
export interface MakeBlueprint {
  name?: string;
  flow: MakeModule[];
}

/** A Zap: each step's fields map earlier steps' output as `{{stepId__a__b}}`. */
export interface ZapStep {
  id: string;
  title?: string;
  app: string; // e.g. "stripe", "StripeCLIAPI"
  action: string; // e.g. "new_invoice"
  params?: unknown;
}
export interface Zap {
  title?: string;
  steps: ZapStep[];
}

function* strings(value: unknown): Generator<string> {
  if (typeof value === "string") yield value;
  else if (Array.isArray(value)) for (const v of value) yield* strings(v);
  else if (value && typeof value === "object") for (const v of Object.values(value)) yield* strings(v);
}

/** Collects reads given a step's texts, a reference pattern, and how to turn a match into (source id, segments). */
function collect(
  steps: Array<{ name: string; texts: Iterable<string> }>,
  sources: Map<string, VendorSource>,
  ref: RegExp,
  parse: (m: RegExpMatchArray) => { from: string; segments: string[] },
): FieldRead[] {
  const out = new Map<string, FieldRead>();
  for (const step of steps) {
    for (const text of step.texts) {
      for (const m of text.matchAll(ref)) {
        const { from, segments: raw } = parse(m);
        const src = sources.get(from);
        const segments = src ? stripPrefix(raw, src.envelope) : [];
        if (!src || segments.length === 0) continue;
        const path = [src.object, ...segments].filter(Boolean).join(".");
        out.set(`${src.vendor}|${path}|${step.name}`, { vendor: src.vendor, path, step: step.name });
      }
    }
  }
  return [...out.values()];
}

/** Flattens router branches so every module is visited once. */
export function makeModules(flow: MakeModule[]): MakeModule[] {
  return flow.flatMap((m) => [m, ...(m.routes ?? []).flatMap((r) => makeModules(r.flow))]);
}

/** Vendor fields each Make module reads: `{{1.parent.subscription}}` after a `stripe:` module 1. */
export function extractMakeFieldPaths(bp: MakeBlueprint): FieldRead[] {
  const modules = makeModules(bp.flow);
  const sources = new Map<string, VendorSource>();
  for (const m of modules) {
    const [app = "", action = ""] = m.module.split(":");
    // A watch-events module filtered to e.g. invoice.paid outputs the event; the invoice is under data.object.
    const event = (m.parameters as { eventTypes?: unknown[] } | undefined)?.eventTypes?.[0];
    const src = typeof event === "string" ? sourceFromApp(app, event, true) : sourceFromApp(app, action);
    if (src) sources.set(String(m.id), src);
  }
  const steps = modules.map((m) => ({ name: String(m.id), texts: strings([m.mapper, m.parameters]) }));
  // `1.lines.data[].price.id` or `1.lines.data[1].price.id`, inside {{ }} or a function call.
  return collect(steps, sources, /(?<![\w.])(\d+)((?:\.[A-Za-z_][\w]*(?:\[\d*\])?)+)/g, (m) => ({
    from: m[1]!,
    segments: m[2]!.slice(1).split(".").map((s) => s.replace(/\[\d*\]$/, "[]")),
  }));
}

/** Vendor fields each Zap step reads: `{{123__parent__subscription}}` after a Stripe step 123. */
export function extractZapierFieldPaths(zap: Zap): FieldRead[] {
  const sources = new Map<string, VendorSource>();
  for (const s of zap.steps) {
    const src = sourceFromApp(s.app.replace(/CLIAPI$/i, ""), s.action);
    if (src) sources.set(s.id, src);
  }
  const steps = zap.steps.map((s) => ({ name: s.id, texts: strings(s.params) }));
  return collect(steps, sources, /\{\{\s*(\w+?)__([\w[\]]+?(?:__[\w[\]]+?)*)\s*\}\}/g, (m) => ({
    from: m[1]!,
    segments: m[2]!.split("__"),
  }));
}
