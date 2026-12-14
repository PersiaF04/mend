// README screenshots of the app Vercel serves (web/dist once it has an index.html, else web/),
// at 1440x900 and 390x844. Writes docs/screens/<page>-<width>.png. Run: node test/quality/screens.mjs
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { viewports } from "./bar.mjs";
import { serve } from "./serve.mjs";

// CI installs @playwright/test here; elsewhere, fall back to a global playwright.
const { chromium } = await import("@playwright/test").catch(() => createRequire(`${process.env.NODE_PATH ?? ""}/`)("playwright"));
const root = fileURLToPath(new URL("../../", import.meta.url));
const built = existsSync(resolve(root, "web/dist/index.html"));
const dir = process.env.SCREENS_DIR ?? (built ? "web/dist" : "web");
const pages = (process.env.SCREENS_PAGES ?? (built ? "/break" : "break.html")).split(",");
const out = resolve(root, process.env.SCREENS_OUT ?? "docs/screens");
mkdirSync(out, { recursive: true });

const server = await serve(resolve(root, dir), { spa: built });
const browser = await chromium.launch();
try {
  for (const file of pages) {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2, reducedMotion: "reduce" });
      await page.goto(`${server.url}/${file.replace(/^\//, "")}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const name = `${file.replace(/\.html$/, "").replace(/^\//, "") || "index"}-${vp.width}.png`;
      await page.screenshot({ path: resolve(out, name) });
      console.log(`${dir}/${file} at ${vp.width}x${vp.height} -> ${name}`);
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
