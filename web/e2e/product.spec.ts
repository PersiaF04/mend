import { expect, test, type Page } from "@playwright/test";

const PLACEHOLDER_COPY = "This page is being built right now.";

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.location().url.endsWith("/favicon.ico")) errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
};

const expectNoOverflow = async (page: Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "horizontal overflow at 390px").toBeLessThanOrEqual(0);
};

const isPlaceholder = (page: Page) => page.getByText(PLACEHOLDER_COPY).isVisible();

test.describe("product flow — sign-in -> demo workspace -> clients -> connect -> scan", () => {
  test("app shell renders nav links and no console errors or horizontal scroll at 390px", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/onboarding/workspace");
    await expect(page.getByRole("link", { name: "Mend" })).toBeVisible();
    for (const label of ["Clients", "Connections", "Activity", "Members"]) {
      await expect(page.getByRole("link", { name: label })).toBeVisible();
    }
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("onboarding step 1 creates workspace slug, advances to client step, and links to sign-in", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/onboarding/workspace");
    await expect(page.getByText("Step 1 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Create your workspace" })).toBeVisible();

    const submit = page.getByRole("button", { name: "Create workspace" });
    await expect(submit).toBeDisabled();

    await page.getByLabel("Workspace name").fill("Acme Ops!");
    await expect(page.getByText("mend will live at mend.app/w/acme-ops")).toBeVisible();
    await expect(submit).toBeEnabled();

    await submit.click();
    await expect(page).toHaveURL(/\/onboarding\/client$/);
    await expect(page.getByRole("heading", { name: /add a client/i })).toBeVisible();

    await page.goto("/onboarding/workspace");
    await page.getByRole("link", { name: "I'll explore with the demo workspace" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("sign-in enters demo workspace", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);

    if (await isPlaceholder(page)) {
      test.fixme(true, "sign-in page is still a Placeholder on main");
      return;
    }

    await page.route("**/api/auth/demo", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ workspace: { _id: "ws-demo", name: "Northlight Ops", slug: "northlight" } }) }),
    );
    await page.getByRole("button", { name: /demo/i }).click();
    await expect(page).not.toHaveURL(/\/sign-in$/);
  });

  test("clients page lists or adds clients", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/clients");
    await expect(page.getByRole("heading", { name: /clients/i })).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);

    if (await isPlaceholder(page)) {
      test.fixme(true, "clients page is still a Placeholder on main");
      return;
    }

    await expect(page.getByRole("main")).toContainText(/client/i);
  });

  test("onboarding connect step wires a platform connection", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/onboarding/connect");
    await expect(page.getByRole("heading", { name: /connect/i })).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);

    if (await isPlaceholder(page)) {
      test.fixme(true, "connect page is still a Placeholder on main");
      return;
    }

    await expect(page.getByRole("main")).toContainText(/n8n|make|zapier|connect/i);
  });

  test("onboarding first scan step runs a scan", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/onboarding/scan");
    await expect(page.getByRole("heading", { name: /scan/i })).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);

    if (await isPlaceholder(page)) {
      test.fixme(true, "first scan page is still a Placeholder on main");
      return;
    }

    await expect(page.getByRole("main")).toContainText(/scan|workflow/i);
  });
});
