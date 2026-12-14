/**
 * `npm run diagrams` writes every generated architecture file from docs/architecture/architecture.yaml.
 * `npm run diagrams -- --check` writes nothing and exits 1 if a file is out of date.
 * `npm run diagrams -- --svg` also exports overview.svg (Playwright Chromium; CI uploads it as an artifact).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadModel } from "./model.ts";
import { renderReadme } from "./mermaid.ts";
import { renderOverview } from "./excalidraw.ts";
import { architectureSection, spliceReadme } from "./readme.ts";

const DIR = new URL("../../docs/architecture/", import.meta.url);

/** A generated file's path from the repo root. */
const shown = (name: string) => (name.startsWith("../../") ? name.slice(6) : `docs/architecture/${name}`);

/** Generated file name (relative to docs/architecture) → its contents. */
export function generate(): Record<string, string> {
  const m = loadModel();
  const root = readFileSync(new URL("../../README.md", DIR), "utf8");
  return { "README.md": renderReadme(m), "overview.excalidraw": renderOverview(m), "../../README.md": spliceReadme(root, architectureSection(m)) };
}

export function stale(): string[] {
  return Object.entries(generate())
    .filter(([name, text]) => {
      try { return readFileSync(new URL(name, DIR), "utf8") !== text; } catch { return true; }
    })
    .map(([name]) => shown(name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const out = stale();
    if (out.length) { console.error(`out of date with architecture.yaml: ${out.join(", ")}; run npm run diagrams`); process.exit(1); }
    console.log("diagrams are up to date");
  } else {
    for (const [name, text] of Object.entries(generate())) writeFileSync(new URL(name, DIR), text);
    console.log(`wrote ${Object.keys(generate()).map(shown).join(", ")}`);
    if (process.argv.includes("--svg")) await import(new URL("./render-svg.mjs", import.meta.url).href);
  }
}
