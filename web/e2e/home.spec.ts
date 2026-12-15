import { expect, test, type Page } from "@playwright/test";

/**
 * Home page, round-5 fidelity (#602): pixel screenshots at 390x844 and
 * 1440x900 — drift fails CI. Goldens live in home.spec.ts-snapshots/ and
 * were generated from the merged page; regenerate with
 * `npx playwright test --update-snapshots` when the design moves on purpose.
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4173";

/** Client routes load through the app shell — same rewrite as invite.spec.ts. */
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
  // Registered first; the specific handlers below win (last match has priority).
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  // The "{}" catch-all is the wrong shape for /api/workflows, /api/impacts and
  // /api/approvals, so Home falls back to its fixtures and shows the "Example data"
  // tags: the look these goldens pin. Live data drops the tags (#640).
  // A signed-in demo user keeps the greeting ("Evening, Persia.") deterministic.
  await page.route("**/api/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: { login: "Persia" }, workspace: { name: "Mend" }, workspaces: [{ _id: "ws-mend", name: "Mend" }] }),
    }),
  );
  await page.goto(path);
}

async function shoot(page: Page, width: number, height: number, name: string) {
  // Pin the clock so the daypart greeting ("Evening.") is deterministic.
  await page.clock.install({ time: new Date("2026-12-15T19:00:00") });
  await page.setViewportSize({ width, height });
  await gotoApp(page, "/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("heading", { name: /automations broke|Mend has the fix/ })).toBeVisible();
  await expect(page).toHaveScreenshot(name, { fullPage: true, maxDiffPixelRatio: 0.02 });
}

test.describe("home — round 5 (#602)", () => {
  test("phone 390", async ({ page }) => {
    await shoot(page, 390, 844, "home-390.png");
  });
  test("desktop 1440", async ({ page }) => {
    await shoot(page, 1440, 900, "home-1440.png");
  });
});

/** #633 — drive the live home with a real SSE stream instead of mocks. */
test.describe("home — live events (#633)", () => {
  test("a flagged break lands, approve morphs it fixed", async ({ page }) => {
    // Route order matters: register the app-shell rewrite + api catch-all first,
    // then the SSE route and the signed-in user (last match wins).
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
    // Settling the landed workflow itself: the morph holds under the pinned clock,
    // and the durable outcome is the next need leading after it clears.
    const frames = [
      ["flagged", { stage: "flagged", collection: "impacts", doc: { workflowId: "wf-bronte-zapier", client: "Brontë Bakery", node: "Order ping", detectedAt: "2026-12-15T12:00:00Z" } }],
      ["proved", { stage: "proved", collection: "matches", doc: { fixId: "fix-live-1", workflowId: "wf-bronte-zapier" } }],
      ["approved", { stage: "approved", collection: "approvals", doc: { fixId: "fix-live-1", decision: "approved" } }],
    ];
    const sse = frames.map(([ev, d]) => `event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`).join("");
    await page.route("**/api/events", (route) =>
      route.fulfill({ status: 200, contentType: "text/event-stream", body: sse }),
    );
    await page.route("**/api/me", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: { login: "Persia" }, workspace: { name: "Mend" }, workspaces: [{ _id: "ws-mend", name: "Mend" }] }),
      }),
    );

    // The pinned clock freezes the 1600ms morph beat so it's assertable, not a race.
    await page.clock.install();
    await page.goto("/");

    // The landed break leads the card.
    await expect(page.getByRole("heading", { name: /Order pings needs you/ })).toBeVisible({ timeout: 10000 });
    // Approve morphs the card's message to the fixed output (the landed impact's client).
    // Scoped to the card's .good span — group headers in Recent activity also name the client.
    await expect(page.locator(".good", { hasText: "Brontë Bakery" })).toBeVisible({ timeout: 10000 });
    // Advancing past the morph beat clears the settled card; the next need leads.
    await page.clock.runFor(2000);
    await expect(page.getByRole("heading", { name: "Send invoice", exact: true })).toBeVisible({ timeout: 10000 });
    // The live line ticks off real events.
    await expect(page.getByText(/Last checked (just now|\d+ (min|h|d) ago)/)).toBeVisible();
  });
});
