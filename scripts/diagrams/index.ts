/**
 * `npm run diagrams` writes every generated architecture file from docs/architecture/architecture.yaml.
 * `npm run diagrams -- --check` writes nothing and exits 1 if a file is out of date.
 * `npm run diagrams -- --svg` also exports overview.svg (Playwright Chromium; CI does this on main).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadModel } from "./model.ts";
import { renderReadme } from "./mermaid.ts";
import { renderOverview } from "./excalidraw.ts";

const DIR = new URL("../../docs/architecture/", import.meta.url);

/** Generated file name → its contents. */
export function generate(): Record<string, string> {
  const m = loadModel();
  return { "README.md": renderReadme(m), "overview.excalidraw": renderOverview(m) };
}

export function stale(): string[] {
  return Object.entries(generate())
    .filter(([name, text]) => {
      try { return readFileSync(new URL(name, DIR), "utf8") !== text; } catch { return true; }
    })
    .map(([name]) => `docs/architecture/${name}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const out = stale();
    if (out.length) { console.error(`out of date with architecture.yaml: ${out.join(", ")}; run npm run diagrams`); process.exit(1); }
    console.log("diagrams are up to date");
  } else {
    for (const [name, text] of Object.entries(generate())) writeFileSync(new URL(name, DIR), text);
    console.log(`wrote ${Object.keys(generate()).map((n) => `docs/architecture/${n}`).join(", ")}`);
    if (process.argv.includes("--svg")) await import(new URL("./render-svg.mjs", import.meta.url).href);
  }
}
