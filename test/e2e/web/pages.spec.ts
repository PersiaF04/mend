import { test, expect } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Every static web/*.html at phone and desktop size: no console errors, no sideways scroll, main button in view.
 * index.html is the Vite entry (#118): unbuilt it only references /src/main.tsx, so it is audited built, by route,
 * in test/quality, not here. */
const WEB = fileURLToPath(new URL("../../../web/", import.meta.url));
export const staticPages = (files: string[]) => files.filter((f) => f.endsWith(".html") && f !== "index.html");
const pages = existsSync(WEB) ? staticPages(readdirSync(WEB)) : [];
const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

test("the Vite entry is not audited as a static page", () => {
  expect(staticPages(["index.html", "break.html", "mend.css"])).toEqual(["break.html"]);
});

test("web/ has pages", () => {
  test.skip(pages.length === 0, "no raw web/*.html left: every page is a React route, audited built in test/quality");
  expect(pages.length).toBeGreaterThan(0);
});

for (const page of pages) {
  for (const size of sizes) {
    test(`${page} at ${size.width}x${size.height}`, async ({ page: tab }) => {
      const errors: string[] = [];
      tab.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      tab.on("pageerror", (e) => errors.push(e.message));
      await tab.setViewportSize(size);
      await tab.goto(`/${page}`, { waitUntil: "networkidle" });
      await tab.screenshot({ path: `screenshots/${page.replace(/\.html$/, "")}-${size.name}.png`, fullPage: true });

      expect(errors, "console errors").toEqual([]);
      if (size.width === 390) {
        const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, "horizontal scroll at 390px").toBeLessThanOrEqual(0);
      }
      const primary = tab.locator(".btn.primary");
      const anyBtn = tab.locator(".btn");
      const main = (await primary.count()) ? primary.first() : (await anyBtn.count()) ? anyBtn.first() : tab.locator("button").first();
      test.skip((await main.count()) === 0, `${page} has no button to check`);
      await expect(main, "main button visible").toBeVisible();
      await expect(main, "main button in view without scrolling").toBeInViewport({ ratio: 1 });
    });
  }
}
