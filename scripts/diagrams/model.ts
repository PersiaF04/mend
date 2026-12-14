/** Loads docs/architecture/architecture.yaml and checks every reference in it. */
import { readFileSync } from "node:fs";
import { parse } from "yaml";

export interface Element { id: string; name: string; description: string; tech?: string; path?: string }
export type Kind = "person" | "system" | "external" | "container" | "store";
export interface Rel { id?: string; from: string; to: string; label: string; tech: string; style?: "call" | "event" }
export interface Model {
  system: Element;
  people: Element[];
  external: Element[];
  containers: Element[];
  stores: Element[];
  context: Rel[];
  containers_rel: Rel[];
  flow: { stage: string; steps: string[] }[];
  overview: { title: string; note: string; bands: { name: string; ids: string[] }[]; arrows: string[] };
}

export const MODEL_PATH = new URL("../../docs/architecture/architecture.yaml", import.meta.url);

export function loadModel(text = readFileSync(MODEL_PATH, "utf8")): Model {
  const m = parse(text) as Model;
  const ids = new Set(elements(m).keys());
  const relIds = new Set(m.containers_rel.map((r) => r.id));
  const bad: string[] = [];
  for (const r of [...m.context, ...m.containers_rel]) for (const e of [r.from, r.to]) if (!ids.has(e)) bad.push(`relation endpoint ${e}`);
  for (const f of m.flow) for (const s of f.steps) if (!relIds.has(s)) bad.push(`flow step ${s}`);
  for (const b of m.overview.bands) for (const id of b.ids) if (id !== "_" && !ids.has(id)) bad.push(`overview box ${id}`);
  for (const a of m.overview.arrows) if (!relIds.has(a)) bad.push(`overview arrow ${a}`);
  if (bad.length) throw new Error(`architecture.yaml: unknown ${bad.join(", ")}`);
  return m;
}

/** Every element by id, with its C4 kind. */
export function elements(m: Model): Map<string, Element & { kind: Kind }> {
  const all = new Map<string, Element & { kind: Kind }>();
  const add = (kind: Kind, list: Element[]) => list.forEach((e) => all.set(e.id, { ...e, kind }));
  add("system", [m.system]);
  add("person", m.people);
  add("external", m.external);
  add("container", m.containers);
  add("store", m.stores);
  return all;
}

/** `verb phrase [technology]`, the label on every arrow. */
export const arrowLabel = (r: Rel) => (r.tech ? `${r.label} [${r.tech}]` : r.label);
