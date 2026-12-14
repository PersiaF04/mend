import { strict as assert } from "node:assert";
import { test } from "node:test";
import { appRoutes } from "./routes.mjs";
import { diffPercent } from "./compare.mjs";
import { chromium } from "@playwright/test";

test("reads every route path from App.tsx, skipping the catch-all", () => {
  const src = `const demo = [{ path: "/", name: "Home" }, { path: '/map' }];
    const product = [{ path: "/settings/danger", element: <X /> }];
    <Route path="*" element={<X />} /> <Route key={r.path} path={r.path} />`;
  assert.deepEqual(appRoutes(src), ["/", "/map", "/settings/danger"]);
});

test("diffPercent is 0 for identical shots and 100 for opposite ones", async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 40, height: 40 } });
  const shot = async (bg) => { await page.setContent(`<body style="margin:0;background:${bg}">`); return page.screenshot(); };
  const white = await shot("#fff"), black = await shot("#000");
  assert.equal(await diffPercent(page, white, white), 0);
  assert.equal(await diffPercent(page, white, black), 100);
  await browser.close();
});
