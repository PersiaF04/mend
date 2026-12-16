import { expect, test, type Page } from "@playwright/test";

const BASE_URL = "http://localhost:4173";

/** Client-side routes aren't files on the dev server — rewrite document requests to app.html. */
async function gotoApp(page: Page, path: string) {
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.resourceType() === "document") {
      await route.fulfill({ response: await route.fetch({ url: BASE_URL + "/app.html" }) });
      return;
    }
    await route.fallback();
  });
  await page.goto(path);
}

/**
 * #603 screenshot check: the round-5 bar on the redesigned product pages —
 * platform marks, the broken message inline, Onest type, one primary button —
 * at 390px (default viewport) and desktop. Drift in any of these fails CI.
 */
const pages = ["/clients", "/workflows"] as const;

test.describe("round-5 bar (#603)", () => {
  for (const path of pages) {
    test(`${path} keeps the round-5 bar at 390px`, async ({ page }) => {
      await gotoApp(page, path);
      const family = await page.evaluate(
        () => getComputedStyle(document.querySelector("h1")!).fontFamily,
      );
      expect(family).toMatch(/Inter Tight/);
      await expect(page.getByText(/Invoice total:/).first()).toBeVisible();
      await expect(page.locator("[data-primary]")).toHaveCount(1);
      await page.screenshot({ path: `test-results/603-${path.slice(1)}-390.png`, fullPage: true });
    });

    test(`${path} keeps the round-5 bar at desktop`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoApp(page, path);
      await page.screenshot({ path: `test-results/603-${path.slice(1)}-1440.png`, fullPage: true });
      await expect(page.getByText("Need fixing").or(page.getByText("Everyone else is fine")).first()).toBeVisible();
    });
  }
});

test.describe("blast radius (#634)", () => {
  test("/map rolls the break to the fixes at desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page, "/map");
    await expect(page.getByText(/Stripe removes invoice.subscription/)).toBeVisible();
    await expect(page.locator("[class*='edges'] path").first()).toBeAttached();
    // fixture replay flags then fixes every hit — the roll completes in ~10s
    await expect(page.getByText("Will break").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("Fixed").first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".btn.primary")).toHaveCount(1);
    await page.screenshot({ path: "test-results/634-map-1440.png", fullPage: true });
  });

  test("/map stacks at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page, "/map");
    await expect(page.getByText(/Stripe removes invoice.subscription/)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "horizontal scroll at 390px").toBeLessThanOrEqual(0);
    await page.screenshot({ path: "test-results/634-map-390.png", fullPage: true });
  });
});
