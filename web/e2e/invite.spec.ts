import { expect, test, type Page } from "@playwright/test";

const PLACEHOLDER_COPY = "This page is being built right now.";
const SAMPLE_TOKEN = "mi-e2e-token-123456";

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "horizontal scroll at 390px").toBeLessThanOrEqual(0);
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.location().url.endsWith("/favicon.ico")) errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

test.describe("invite flow", () => {
  test("invite routes render in the app shell at 390px without console errors", async ({ page }) => {
    const errors = trackErrors(page);

    await page.goto("/settings/invite", { waitUntil: "networkidle" });
    await expect(page.getByRole("link", { name: "Mend" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Invite link" })).toBeVisible();

    await page.goto(`/invite/${SAMPLE_TOKEN}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("link", { name: "Mend" })).toBeVisible();
    await expect(page.getByRole("heading").first()).toBeVisible();

    expect(errors, "console or page errors").toEqual([]);
  });

  test("owner copies and regenerates an invite link on /settings/invite", async ({ page, context }) => {
    const errors = trackErrors(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);

    let minted = 0;
    await page.route("**/api/invites", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: [] });
        return;
      }
      minted += 1;
      const token = `mi-e2e-minted-${minted}`;
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      await route.fulfill({
        status: 201,
        json: {
          invite: { _id: `inv_${minted}`, workspaceId: "ws_acme", role: "engineer", createdBy: "u_owner", expiresAt },
          token,
          path: `/invite/${token}`,
        },
      });
    });

    await page.goto("/settings/invite", { waitUntil: "networkidle" });
    test.fixme(await page.getByText(PLACEHOLDER_COPY).isVisible(), "pending #182: /settings/invite page not merged yet");

    const linkField = page.getByRole("textbox", { name: /invite link/i });
    await expect(linkField).toBeVisible();
    const initialUrl = await linkField.inputValue();
    expect(initialUrl).toContain("/invite/");

    await page.getByRole("button", { name: /^copy$/i }).click();
    await expect(page.getByRole("button", { name: /^copied$/i })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(initialUrl);

    await page.getByRole("button", { name: /make a new link/i }).click();
    await expect(linkField).not.toHaveValue(initialUrl);
    await expectNoOverflow(page);
    expect(errors, "console or page errors").toEqual([]);
  });

  test("teammate accepts a valid invite on /invite/:token", async ({ page }) => {
    const errors = trackErrors(page);
    let acceptedToken: string | undefined;

    await page.route("**/api/invites/accept", async (route) => {
      const body = route.request().postDataJSON() as { token?: string };
      acceptedToken = body.token;
      await route.fulfill({ status: 200, json: { workspaceId: "ws_acme", role: "engineer" } });
    });

    await page.goto(`/invite/${SAMPLE_TOKEN}`, { waitUntil: "networkidle" });
    const unmerged =
      (await page.getByRole("heading", { name: "Page not found" }).isVisible()) ||
      (await page.getByText(PLACEHOLDER_COPY).isVisible());
    test.fixme(unmerged, "pending #256: /invite/:token accept page not merged yet");

    await page.getByRole("button", { name: /accept|join/i }).click();
    await expect.poll(() => acceptedToken).toBe(SAMPLE_TOKEN);
    await expectNoOverflow(page);
    expect(errors, "console or page errors").toEqual([]);
  });

  test("used or expired invite shows a plain error on /invite/:token", async ({ page }) => {
    const errors = trackErrors(page);

    await page.route("**/api/invites/accept", async (route) => {
      await route.fulfill({
        status: 410,
        json: { error: { code: "invite_used", message: "this invite was already used or revoked" } },
      });
    });

    await page.goto(`/invite/${SAMPLE_TOKEN}`, { waitUntil: "networkidle" });
    const unmerged =
      (await page.getByRole("heading", { name: "Page not found" }).isVisible()) ||
      (await page.getByText(PLACEHOLDER_COPY).isVisible());
    test.fixme(unmerged, "pending #256: /invite/:token accept page not merged yet");

    await page.getByRole("button", { name: /accept|join/i }).click();
    await expect(page.getByText(/used|expired|invalid|revoked/i)).toBeVisible();
    await expectNoOverflow(page);
    expect(errors, "console or page errors").toEqual([]);
  });
});
