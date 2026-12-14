import { makeModules, type MakeBlueprint, type Zap } from "../../ingest/fieldpaths/blueprints.ts";
import { stripPrefix } from "../../ingest/fieldpaths/path.ts";
import { sourceFromApp, type VendorSource } from "../../ingest/fieldpaths/vendors.ts";
import type { Dep } from "./types.ts";

type Src = VendorSource & { label: string };
type Step = { id: string; name: string; texts: unknown };

function* strings(value: unknown): Generator<string> {
  if (typeof value === "string") yield value;
  else if (Array.isArray(value)) for (const v of value) yield* strings(v);
  else if (value && typeof value === "object") for (const v of Object.values(value)) yield* strings(v);
}

/** Deps from `steps`, given each source step and how a reference match splits into (step id, segments). */
function collect(steps: Step[], sources: Map<string, Src>, ref: RegExp, split: (m: RegExpMatchArray) => [string, string[]]): Dep[] {
  const out = new Map<string, Dep>();
  for (const step of steps) {
    for (const text of strings(step.texts)) {
      for (const m of text.matchAll(ref)) {
        const [from, raw] = split(m);
        const src = sources.get(from);
        const rest = src ? stripPrefix(raw, src.envelope) : [];
        if (!src || rest.length === 0) continue;
        const fieldPath = [src.object, ...rest].filter(Boolean).join(".");
        const dep: Dep = { vendor: src.vendor, source: src.label, nodeId: step.id, nodeName: step.name, fieldPath, expr: m[0] };
        out.set(`${step.id}|${fieldPath}|${dep.expr}`, dep);
      }
    }
  }
  return [...out.values()];
}

/** Modules and steps are named by label or title, else id, as the importers name workflow nodes. */

/** Every vendor field each Make module reads: `{{1.data.object.subscription}}` after a `stripe:watchEvents` module 1. */
export function makeDeps(bp: MakeBlueprint): Dep[] {
  const modules = makeModules(bp.flow);
  const sources = new Map<string, Src>();
  for (const m of modules) {
    const [app = "", action = ""] = m.module.split(":");
    const event = (m.parameters as { eventTypes?: unknown[] } | undefined)?.eventTypes?.[0];
    const src = typeof event === "string" ? sourceFromApp(app, event, true) : sourceFromApp(app, action);
    if (src) sources.set(String(m.id), { ...src, label: typeof event === "string" ? event : m.module });
  }
  const steps = modules.map((m) => ({ id: String(m.id), name: m.label ?? String(m.id), texts: [m.mapper, m.parameters] }));
  return collect(steps, sources, /(?<![\w.])(\d+)((?:\.[A-Za-z_]\w*(?:\[\d*\])?)+)/g, (m) => [
    m[1]!,
    m[2]!.slice(1).split(".").map((s) => s.replace(/\[\d*\]$/, "[]")),
  ]);
}

/** Every vendor field each Zap step reads: `{{1__subscription}}` after a Stripe step 1. */
export function zapierDeps(zap: Zap): Dep[] {
  const sources = new Map<string, Src>();
  for (const s of zap.steps) {
    const src = sourceFromApp(s.app.replace(/CLIAPI$/i, ""), s.action);
    const event = (s.params as { event?: unknown } | undefined)?.event;
    if (src) sources.set(s.id, { ...src, label: typeof event === "string" ? event : `${s.app.replace(/CLIAPI$/i, "")}:${s.action}` });
  }
  const steps = zap.steps.map((s) => ({ id: s.id, name: s.title ?? s.id, texts: s.params }));
  return collect(steps, sources, /\{\{\s*(\w+?)__([\w[\]]+?(?:__[\w[\]]+?)*)\s*\}\}/g, (m) => [m[1]!, m[2]!.split("__")]);
}
