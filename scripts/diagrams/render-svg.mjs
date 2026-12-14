// Exports docs/architecture/overview.excalidraw to overview.svg the way excalidraw.com does, headlessly:
// Excalidraw's exportToSvg in Playwright Chromium, with Virgil embedded and the editable scene inside the SVG.
//   npm run diagrams -- --svg      (needs network for jsDelivr, and Playwright with Chromium)
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const VERSION = "0.18.1";
const CDN = `https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@${VERSION}`;
const scenePath = new URL("../../docs/architecture/overview.excalidraw", import.meta.url);
const svgPath = new URL("../../docs/architecture/overview.svg", import.meta.url);

const require = createRequire(import.meta.url);
const load = (name) => { try { return require(name); } catch { return null; } };
const { chromium } = load("playwright") ?? load("@playwright/test") ?? (() => { throw new Error("install playwright: npm i --no-save playwright"); })();

const page = `<!doctype html><style>@font-face{font-family:Virgil;src:url(${CDN}/dist/prod/fonts/Virgil/Virgil-Regular.woff2)}</style>
<script>window.EXCALIDRAW_ASSET_PATH = "${CDN}/dist/prod/";</script>
<script type="module">
import { exportToSvg } from "${CDN}/+esm";
window.render = async (scene) => {
  await document.fonts.load("20px Virgil");
  const svg = await exportToSvg({ elements: scene.elements, files: scene.files ?? {},
    appState: { ...scene.appState, exportBackground: true, exportEmbedScene: true } });
  return svg.outerHTML;
};
window.ready = true;
</script>`;

const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  tab.on("pageerror", (e) => console.error("page:", e.message));
  await tab.setContent(page);
  await tab.waitForFunction(() => window.ready === true, null, { timeout: 60_000 });
  const svg = await tab.evaluate((s) => window.render(s), JSON.parse(readFileSync(scenePath, "utf8")));
  writeFileSync(svgPath, svg + "\n");
  console.log("wrote docs/architecture/overview.svg");
} finally {
  await browser.close();
}
