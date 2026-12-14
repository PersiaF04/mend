import { readAccessChain, stripPrefix } from "./path.ts";
import { sourceFromApp, sourceFromUrl, sourceFromWebhook, type VendorSource } from "./vendors.ts";

/** The parts of an n8n workflow export the extractor reads. */
export interface N8nWorkflowShape {
  nodes: Array<{ name: string; type: string; parameters?: Record<string, unknown> }>;
  connections?: Record<string, { main?: Array<Array<{ node: string }> | null> }>;
}

/** One vendor field a workflow step reads, e.g. stripe `invoice.subscription` in "Send email". */
export interface FieldRead {
  vendor: string;
  path: string;
  step: string;
}

/** Nodes that hand their input item through unchanged, so `$json` after them still means the vendor object. */
const PASS_THROUGH = /\.(?:if|filter|switch|merge|noOp|wait|splitInBatches|limit|sort|removeDuplicates)$/;
const CODE_KEYS = new Set(["jsCode", "functionCode", "code"]);

/** Expression roots. Group `name` is a referenced node; no name means the node's own input. */
const ROOTS: RegExp[] = [
  /\$json\b/g,
  /\$input\.(?:item|first\(\)|last\(\)|all\(\)\[\d+\])\.json\b/g,
  /\$\(\s*(['"`])(?<name>.*?)\1\s*\)\.(?:item|first\(\)|last\(\)|all\(\)\[\d+\]|itemMatching\([^)]*\))\.json\b/g,
  /\$node\[\s*(['"])(?<name>.*?)\1\s*\]\.json\b/g,
  /\$items\(\s*(['"])(?<name>.*?)\1\s*\)\[\d+\]\.json\b/g,
];
const CODE_ROOTS: RegExp[] = [/\bitem\.json\b/g];

function sourceOf(node: N8nWorkflowShape["nodes"][number]): VendorSource | undefined {
  const p = node.parameters ?? {};
  if (/\.webhook$/.test(node.type)) return sourceFromWebhook(`${node.name} ${String(p.path ?? "")}`);
  if (/\.httpRequest$/.test(node.type)) return typeof p.url === "string" ? sourceFromUrl(p.url) : undefined;
  const app = /\.([A-Za-z]+?)(Trigger)?$/.exec(node.type);
  if (!app) return undefined;
  const events = Array.isArray(p.events) ? p.events : [];
  const event = typeof events[0] === "string" ? events[0] : undefined;
  if (app[2] || event) return sourceFromApp(app[1]!, event ?? "", true);
  return sourceFromApp(app[1]!, typeof p.resource === "string" ? p.resource : "");
}

/** Every string inside a node's parameters, tagged with whether it is code. */
function* texts(value: unknown, isCode = false): Generator<{ text: string; isCode: boolean }> {
  if (typeof value === "string") {
    if (isCode || value.startsWith("=")) yield { text: value, isCode };
  } else if (Array.isArray(value)) {
    for (const v of value) yield* texts(v);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) yield* texts(v, CODE_KEYS.has(k));
  }
}

/** Computes which vendor field paths each step of an n8n workflow reads. */
export function extractN8nFieldPaths(wf: N8nWorkflowShape): FieldRead[] {
  const byName = new Map(wf.nodes.map((n) => [n.name, n]));
  const parents = new Map<string, string[]>();
  for (const [from, outs] of Object.entries(wf.connections ?? {})) {
    for (const branch of outs.main ?? []) {
      for (const { node } of branch ?? []) parents.set(node, [...(parents.get(node) ?? []), from]);
    }
  }
  const resolve = (name: string, seen = new Set<string>()): VendorSource[] => {
    const node = byName.get(name);
    if (!node || seen.has(name)) return [];
    seen.add(name);
    const own = sourceOf(node);
    if (own) return [own];
    if (!PASS_THROUGH.test(node.type)) return [];
    return (parents.get(name) ?? []).flatMap((p) => resolve(p, seen));
  };

  const out = new Map<string, FieldRead>();
  for (const node of wf.nodes) {
    const inputs = (parents.get(node.name) ?? []).flatMap((p) => resolve(p));
    for (const { text, isCode } of texts(node.parameters)) {
      for (const root of isCode ? [...ROOTS, ...CODE_ROOTS] : ROOTS) {
        for (const m of text.matchAll(root)) {
          const name = m.groups?.name;
          const sources = name === undefined ? inputs : resolve(name);
          const { segments, end } = readAccessChain(text, m.index + m[0].length);
          if (/^\s*=(?!=)/.test(text.slice(end))) continue; // a write, not a read
          for (const src of sources) {
            const rest = stripPrefix(segments, src.envelope);
            if (rest.length === 0 || (src.strict && rest.length === segments.length)) continue;
            const path = [src.object, ...rest].filter(Boolean).join(".");
            out.set(`${src.vendor}|${path}|${node.name}`, { vendor: src.vendor, path, step: node.name });
          }
        }
      }
    }
  }
  return [...out.values()];
}
