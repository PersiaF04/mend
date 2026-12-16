// Builds the site's social card from the design tokens: public/og.svg (the source,
// with the token values inlined), then public/og.png (what scrapers fetch; they
// don't read SVG). Run after a token change: node web/scripts/og.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const tokens = readFileSync(at("../src/styles/tokens.css"), "utf8");
const USED = ["ground", "surface", "ink", "ink-2", "thread", "held"];
const vars = USED.map((name) => {
  const value = tokens.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1];
  if (!value) throw new Error(`token --${name} not found`);
  return `--${name}: ${value};`;
});

const chips = Array.from({ length: 50 }, (_, i) => `<rect x="${80 + (i % 25) * 28}" y="${456 + Math.floor(i / 25) * 28}" width="20" height="20" rx="4" style="fill: var(--held)"/>`).join("");
export const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<style>:root { ${vars.join(" ")} } text { font-family: "Inter Tight", "Inter Tight Variable", system-ui, sans-serif; }</style>
<rect width="1200" height="630" style="fill: var(--ground)"/>
<text x="80" y="120" font-size="40" font-weight="800" letter-spacing="-0.8" style="fill: var(--ink)">Mend</text>
<path d="M80 150 H1120" stroke-width="4" stroke-dasharray="20 12" style="stroke: var(--thread)"/>
<text x="80" y="270" font-size="68" font-weight="800" letter-spacing="-1.4" style="fill: var(--ink)">Fix broken automations</text>
<text x="80" y="350" font-size="68" font-weight="800" letter-spacing="-1.4" style="fill: var(--ink)">before anyone notices.</text>
<text x="80" y="420" font-size="30" style="fill: var(--ink-2)">Predict, prove and approve fixes across n8n, Make and Zapier.</text>
${chips}
<text x="80" y="560" font-size="26" font-weight="600" style="fill: var(--held)">50 of 50 recorded runs passed</text>
</svg>
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(at("../public/og.svg"), svg);
  // Playwright is a machine tool here, not a dependency: require honours NODE_PATH.
  const { chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: at("../public/og.png") });
  await browser.close();
}
