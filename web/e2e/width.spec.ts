import { expect, test, type Page } from "@playwright/test";

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4173";

// Same shell rewrite + signed-in mocks as home.spec.ts: every client route serves app.html,
// APIs get the "{}" catch-all (wrong-shape → fixtures) and /api/me gets a demo user.
async function gotoApp(page: Page, path: string) {
  await page.route("**/*", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.isNavigationRequest() && !pathname.startsWith("/api/") && !pathname.endsWith(".html")) {
      await route.fulfill({ response: await route.fetch({ url: `${BASE_URL}/app.html` }) });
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

/** Every route in App's tables, with :params filled in. */
const ROUTES = [
  "/", "/approve", "/approvals", "/break", "/fixed", "/map", "/report", "/ship",
  "/stage", "/stage/break", "/stage/qr",
  "/activity", "/clients", "/clients/cl-acme", "/connections", "/connections/conn_n8n",
  "/invite/test-token", "/onboarding/client", "/onboarding/connect", "/onboarding/scan",
  "/onboarding/workspace", "/profile", "/settings/danger", "/settings/invite",
  "/settings/members", "/settings/notifications", "/settings/policy", "/sign-in", "/workflows",
];

// Known clipped pages still being fixed under #744 — un-fixme as each lands.
const KNOWN_OVERFLOW: ReadonlySet<string> = new Set([
  "/break", // devin-3: canvas overflows to 503px
  "/stage", // devin-3: nodes + markers overflow to 462px
]);

test.describe("390px — no sideways scroll on any route (#744)", () => {
  for (const path of ROUTES) {
    const spec = KNOWN_OVERFLOW.has(path) ? test.fixme : test;
    spec(`${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoApp(page, path);
      await expect(page.locator("main")).toBeVisible({ timeout: 10000 });
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(390);
    });
  }
});
