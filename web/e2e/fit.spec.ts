import { expect, test, type Page } from "@playwright/test";

const BASE_URL = "http://localhost:4173";

/** Client-side routes aren't files on the dev server — rewrite document requests to app.html.
 * APIs get the "{}" catch-all (wrong-shape → fixtures) and /api/me a demo user, so the guard
 * covers the signed-in chrome (nav, BottomNav) where crowding regresses. */
async function gotoApp(page: Page, path: string) {
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.resourceType() === "document") {
      await route.fulfill({ response: await route.fetch({ url: BASE_URL + "/app.html" }) });
      return;
    }
    await route.fallback();
  });
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/api/events", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: "\n" }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: { login: "Persia" }, workspace: { name: "Mend" }, workspaces: [{ _id: "ws-mend", name: "Mend" }] }),
    }),
  );
  await page.goto(path);
}

/**
 * #744 phone guard: no route may overflow a 390px viewport sideways. Route
 * list mirrors App.tsx (param routes get a demo segment); a page that grows
 * documentElement.scrollWidth past 390 fails here.
 */
const routes = [
  "/", "/approve", "/approvals", "/break", "/fixed", "/map", "/report", "/ship",
  "/stage", "/stage/break", "/stage/qr",
  "/activity", "/clients", "/clients/demo", "/connections", "/connections/demo",
  "/invite/demo", "/onboarding/client", "/onboarding/connect", "/onboarding/scan",
  "/onboarding/workspace", "/profile", "/settings/danger", "/settings/invite",
  "/settings/members", "/settings/notifications", "/settings/policy",
  "/sign-in", "/workflows",
];

test.describe("390px fit (#744)", () => {
  for (const path of routes) {
    test(`${path} does not scroll sideways at 390px`, async ({ page }) => {
      await gotoApp(page, path);
      await expect(page.locator("main")).toBeVisible({ timeout: 10000 });
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${path} overflows a 390px viewport to ${scrollWidth}px`).toBeLessThanOrEqual(390);
    });
  }
});
