import { expect, test, type Page } from "@playwright/test";

/**
 * #851 — e2e cover for the demo pages the storyline loop doesn't touch:
 * /stage/qr (the projector's scan slide), /ship (the phone's ship button) and
 * /stage/break (the judge's tap form). All run at the config viewport
 * (390×844, dark) on vite dev alone: the API is stubbed with page.route —
 * no mongod, no Mend server, no preview traffic.
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4173";
const ORIGIN = new URL(BASE_URL).origin;
const HOST = new URL(BASE_URL).host;

/** Client routes aren't files on the dev server — same rewrite as home.spec.ts. */
async function stubApp(page: Page) {
  await page.route("**/*", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.isNavigationRequest() && !pathname.startsWith("/api/") && !pathname.endsWith(".html")) {
      await route.fulfill({ response: await route.fetch({ url: `${BASE_URL}/app.html` }) });
      return;
    }
    await route.fallback();
  });
  // Catch-all for the shell's reads (/api/me etc). Routes registered later win.
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
}

test.describe("/stage/qr — the judge's scan slide", () => {
  test("renders the QR code and the break link", async ({ page }) => {
    await stubApp(page);
    await page.goto("/stage/qr?token=e2e-token");
    await expect(page.getByRole("heading", { name: "Scan to break it live" })).toBeVisible();
    const code = page.getByRole("img", { name: `QR code for ${ORIGIN}/stage/break?token=e2e-token` });
    await expect(code).toBeVisible();
    // A real matrix drew the path — the error copy is absent.
    await expect(code.locator("path")).toBeAttached();
    await expect(page.getByText(`${HOST}/stage/break`)).toBeVisible();
  });

  test("without a token the slide says what it needs", async ({ page }) => {
    await stubApp(page);
    await page.goto("/stage/qr");
    await expect(page.getByText("This slide needs its token — open /stage/qr?token=…")).toBeVisible();
    await expect(page.getByRole("img", { name: /QR code for/ })).toHaveCount(0);
  });
});

test.describe("/ship — the phone's ship button", () => {
  test("renders ready and ships the real demo change", async ({ page }) => {
    await stubApp(page);
    let shipped: unknown = null;
    await page.route("**/api/changes", async (route) => {
      shipped = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.goto("/ship");
    await expect(page.getByRole("heading", { name: "Ship the Stripe change" })).toBeVisible();
    await expect(page.getByText("Example data · the phone screen at showtime")).toBeVisible();
    const button = page.getByRole("button", { name: "Ship the change" });
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.getByRole("heading", { name: "Shipped." })).toBeVisible();
    // The tap POSTed the basil change record — the success frame isn't a stub.
    expect(shipped).toMatchObject({ _id: "chg-stripe-basil", vendor: "stripe", version: "2025-03-31.basil" });
  });
});

test.describe("/stage/break — the judge's tap form", () => {
  test("renders the form and ticks progress on a confirmed tap", async ({ page }) => {
    await stubApp(page);
    // The demo's event stream: "ready" lights the live pill, "break" ticks the
    // on-screen step once the tap lands — same signals the projector sends.
    const sse = ["ready", "break"].map((ev) => `event: ${ev}\ndata: {}\n\n`).join("");
    await page.route("**/api/events", (route) =>
      route.fulfill({ status: 200, contentType: "text/event-stream", body: sse }),
    );
    let tap: { body: unknown; token: string | undefined } | null = null;
    await page.route("**/api/vendor/admin", async (route) => {
      tap = { body: route.request().postDataJSON(), token: route.request().headers()["x-vendor-admin-token"] };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ registered: "wf-e2e" }) });
    });
    await page.goto("/stage/break?token=e2e-token");
    await expect(page.getByRole("heading", { name: "Break it live." })).toBeVisible();
    await expect(page.getByText("● LIVE · on the big screen")).toBeVisible();
    const name = page.getByPlaceholder("First name");
    await expect(name).toBeVisible();
    const button = page.getByRole("button", { name: /Change how the billing app names the customer/ });
    await expect(button).toBeEnabled();
    await expect(page.getByText("Demo vendor and demo Slack only. No real client is touched.")).toBeVisible();

    await name.fill("Ava");
    await button.click();

    // The confirmed tap flips the page to its progress frame.
    await expect(page.getByRole("heading", { name: "Field renamed." })).toBeVisible();
    expect(tap).toEqual({ body: { version: "v2", by: "Ava" }, token: "e2e-token" });
    const progress = page.getByRole("list", { name: "What the demo is doing" });
    const step = (text: string) => progress.getByRole("listitem").filter({ hasText: text });
    await expect(step("Sent")).toHaveText("✓ Sent");
    await expect(step("On the big screen")).toHaveText("✓ On the big screen");
    await expect(step("Waiting for approval")).toHaveText("◌ Waiting for approval");
  });

  test("a failed tap shows the error, not the progress frame", async ({ page }) => {
    await stubApp(page);
    await page.route("**/api/events", (route) =>
      route.fulfill({ status: 200, contentType: "text/event-stream", body: "event: ready\ndata: {}\n\n" }),
    );
    await page.route("**/api/vendor/admin", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.goto("/stage/break?token=e2e-token");
    await page.getByRole("button", { name: /Change how the billing app names the customer/ }).click();
    await expect(page.getByRole("alert")).toHaveText("Not confirmed — use the backup phone.");
    await expect(page.getByRole("heading", { name: "Break it live." })).toBeVisible();
  });
});
