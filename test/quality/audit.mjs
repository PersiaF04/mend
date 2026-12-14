// Mend's product quality gate (docs/QUALITY.md): every web/*.html page at 390x844 and 1440x900.
// Falls back to design/ while web/ has no pages. Writes out/results.json, out/summary.md,
// a screenshot and a short video per page and viewport. Exits 1 if any check fails.
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checks, sampleShift } from "./checks.mjs";
import { viewports } from "./bar.mjs";
import { serve } from "./serve.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const htmlIn = (d) => (existsSync(resolve(root, d)) ? readdirSync(resolve(root, d)).filter((f) => f.endsWith(".html")).sort() : []);
// The Vite build (#118) is served as an SPA by route; raw web/*.html or design/*.html by file.
const built = existsSync(resolve(root, "web/dist/index.html"));
const dir = process.env.QUALITY_DIR ?? (built ? "web/dist" : htmlIn("web").length ? "web" : "design");
const pages = built && !process.env.QUALITY_DIR
  ? (process.env.QUALITY_ROUTES ?? "/,/break,/fixed,/map,/ship,/approve").split(",")
  : htmlIn(dir);
const out = fileURLToPath(new URL("out/", import.meta.url));
rmSync(out, { recursive: true, force: true });
mkdirSync(out + "video", { recursive: true });

const server = await serve(resolve(root, dir), { spa: built });
const browser = await chromium.launch();
const results = [];
for (const file of pages) {
  for (const vp of viewports) {
    const ctx = await browser.newContext({ viewport: vp, recordVideo: { dir: out + "video", size: vp.width > 600 ? { width: 960, height: 600 } : vp } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    const name = `${file.replace(/\.html$/, "").replace(/^\/$/, "index").replace(/\//g, "")}-${vp.name}`;
    try {
      await page.goto(`${server.url}/${file.replace(/^\//, "")}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready); // font swap is not animation; sample after it
      const boxes = await sampleShift(page);
      await page.screenshot({ path: `${out}${name}.png`, fullPage: true });
      const row = { page: file, viewport: vp.name, checks: {} };
      for (const c of checks) row.checks[c.id] = await Promise.resolve().then(() => c.run({ page, vp, errors, boxes })).catch((e) => ({ ok: false, notes: [`check crashed: ${e.message}`] }));
      results.push(row);
    } finally {
      await ctx.close();
      renameSync(await page.video().path(), `${out}video/${name}.webm`);
    }
  }
}
await browser.close();
server.close();

const cols = checks.map((c) => c.id);
const failed = results.filter((r) => cols.some((c) => !r.checks[c].ok));
const md = [`### Quality gate: ${dir}/ (${pages.length} pages × ${viewports.length} viewports)`, "",
  `| page | viewport | ${cols.join(" | ")} |`, `|---|---|${cols.map(() => ":-:").join("|")}|`,
  ...results.map((r) => `| ${r.page} | ${r.viewport} | ${cols.map((c) => (r.checks[c].ok ? "✅" : "❌")).join(" | ")} |`), "",
  failed.length ? "<details><summary>What failed</summary>\n" : "All checks pass.",
  ...failed.flatMap((r) => [`**${r.page} @ ${r.viewport}**`, ...cols.flatMap((c) => r.checks[c].notes.map((n) => `- ${c}: ${n}`)), ""]),
  failed.length ? "</details>" : "", "", "The bar: [docs/QUALITY.md](../blob/main/docs/QUALITY.md)."];
writeFileSync(out + "results.json", JSON.stringify(results, null, 2));
writeFileSync(out + "summary.md", md.join("\n") + "\n");
console.log(md.join("\n"));
process.exit(failed.length ? 1 : 0);
