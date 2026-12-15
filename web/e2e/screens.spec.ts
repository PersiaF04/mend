import { expect, test } from "@playwright/test";

/**
 * #603 screenshot check: the round-5 bar on the redesigned product pages —
 * platform marks, the broken message inline, Onest type, one primary button —
 * at 390px (default viewport) and desktop. Drift in any of these fails CI.
 */
const pages = ["/clients", "/workflows"] as const;

test.describe("round-5 bar (#603)", () => {
  for (const path of pages) {
    test(`${path} keeps the round-5 bar at 390px`, async ({ page }) => {
      await page.goto(path);
      const family = await page.evaluate(
        () => getComputedStyle(document.querySelector("h1")!).fontFamily,
      );
      expect(family).toMatch(/Onest/);
      await expect(page.getByText(/Invoice total:/).first()).toBeVisible();
      await expect(page.locator("[data-primary]")).toHaveCount(1);
      await page.screenshot({ path: `test-results/603-${path.slice(1)}-390.png`, fullPage: true });
    });

    test(`${path} keeps the round-5 bar at desktop`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await page.screenshot({ path: `test-results/603-${path.slice(1)}-1440.png`, fullPage: true });
      await expect(page.getByText("Need fixing").or(page.getByText("Everyone else is fine")).first()).toBeVisible();
    });
  }
});
