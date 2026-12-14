import { readAccessChain, stripPrefix } from "../../ingest/fieldpaths/path.ts";
import { sourceFromApp, sourceFromUrl, sourceFromWebhook, type VendorSource } from "../../ingest/fieldpaths/vendors.ts";
import type { Dep } from "./types.ts";

type N8nNode = { id?: string; name: string; type: string; parameters?: Record<string, unknown> };
export interface N8nDef {
  nodes: N8nNode[];
  connections?: Record<string, { main?: Array<Array<{ node: string }> | null> }>;
}

type Src = VendorSource & { label: string };

/** Nodes that pass their input item through, so `$json` after them still means the vendor object. */
const PASS_THROUGH = /\.(?:if|filter|switch|merge|noOp|wait|splitInBatches|limit|sort|removeDuplicates)$/;
const CODE_KEYS = new Set(["jsCode", "functionCode", "code"]);
/** Expression roots; group `name` is a referenced node, no name means the node's own input. */
const ROOTS = [
  /\$json\b/g,
  /\$input\.(?:item|first\(\)|last\(\)|all\(\)\[\d+\])\.json\b/g,
  /\$\(\s*(['"`])(?<name>.*?)\1\s*\)\.(?:item|first\(\)|last\(\)|all\(\)\[\d+\]|itemMatching\([^)]*\))\.json\b/g,
  /\$node\[\s*(['"])(?<name>.*?)\1\s*\]\.json\b/g,
  /\$items\(\s*(['"])(?<name>.*?)\1\s*\)\[\d+\]\.json\b/g,
];
const CODE_ROOTS = [/\bitem\.json\b/g];

/** `=https://api.stripe.com/v1/invoices/{{ $json.id }}` → `GET /v1/invoices/{id}`. */
export function endpointOf(method: unknown, url: string): string {
  const path = url.replace(/^=?\s*https?:\/\/[^/?#]+/, "").replace(/\{\{.*?\}\}/g, "{id}").replace(/[?#].*$/, "");
  return `${typeof method === "string" ? method.toUpperCase() : "GET"} ${path || "/"}`;
}

function sourceOf(node: N8nNode): Src | undefined {
  const p = node.parameters ?? {};
  const label = (s: VendorSource | undefined, l: string) => (s ? { ...s, label: l } : undefined);
  if (/\.webhook$/.test(node.type)) {
    const event = /\b[a-z_]+\.[a-z_.]+\b/.exec(node.name)?.[0];
    return label(sourceFromWebhook(`${node.name} ${String(p.path ?? "")}`), event ?? `POST /webhook/${String(p.path ?? "")}`);
  }
  if (/\.httpRequest$/.test(node.type)) return typeof p.url === "string" ? label(sourceFromUrl(p.url), endpointOf(p.method, p.url)) : undefined;
  const app = /\.([A-Za-z]+?)(Trigger)?$/.exec(node.type);
  if (!app) return undefined;
  const event = Array.isArray(p.events) && typeof p.events[0] === "string" ? p.events[0] : undefined;
  if (app[2] || event) return label(sourceFromApp(app[1]!, event ?? "", true), event ?? node.type);
  const resource = typeof p.resource === "string" ? p.resource : "";
  return label(sourceFromApp(app[1]!, resource), [resource, p.operation].filter((x) => typeof x === "string" && x).join(".") || node.type);
}

function* texts(value: unknown, isCode = false): Generator<{ text: string; isCode: boolean }> {
  if (typeof value === "string") {
    if (isCode || value.startsWith("=")) yield { text: value, isCode };
  } else if (Array.isArray(value)) for (const v of value) yield* texts(v);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) yield* texts(v, CODE_KEYS.has(k));
}

/** Every vendor field each node of an n8n workflow reads, with its node id and the expression as written. */
export function n8nDeps(def: N8nDef): Dep[] {
  const byName = new Map(def.nodes.map((n) => [n.name, n]));
  const parents = new Map<string, string[]>();
  for (const [from, outs] of Object.entries(def.connections ?? {}))
    for (const branch of outs.main ?? []) for (const { node } of branch ?? []) parents.set(node, [...(parents.get(node) ?? []), from]);
  const resolve = (name: string, seen = new Set<string>()): Src[] => {
    const node = byName.get(name);
    if (!node || seen.has(name)) return [];
    seen.add(name);
    const own = sourceOf(node);
    if (own) return [own];
    return PASS_THROUGH.test(node.type) ? (parents.get(name) ?? []).flatMap((p) => resolve(p, seen)) : [];
  };

  const out = new Map<string, Dep>();
  for (const node of def.nodes) {
    const inputs = (parents.get(node.name) ?? []).flatMap((p) => resolve(p));
    for (const { text, isCode } of texts(node.parameters)) {
      for (const root of isCode ? [...ROOTS, ...CODE_ROOTS] : ROOTS) {
        for (const m of text.matchAll(root)) {
          const name = m.groups?.name;
          const { segments, end } = readAccessChain(text, m.index + m[0].length);
          if (/^\s*=(?!=)/.test(text.slice(end))) continue; // a write, not a read
          for (const src of name === undefined ? inputs : resolve(name)) {
            const rest = stripPrefix(segments, src.envelope);
            if (rest.length === 0 || (src.strict && rest.length === segments.length)) continue;
            const fieldPath = [src.object, ...rest].filter(Boolean).join(".");
            const dep: Dep = { vendor: src.vendor, source: src.label, nodeId: node.id ?? node.name, nodeName: node.name, fieldPath, expr: text.slice(m.index, end) };
            out.set(`${node.name}|${fieldPath}|${dep.expr}`, dep);
          }
        }
      }
    }
  }
  return [...out.values()];
}
