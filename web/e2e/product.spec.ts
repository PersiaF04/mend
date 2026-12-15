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
 * Product flow (#260): sign-in → try demo workspace → clients → connect → scan.
 *
 * One test per screen, each self-navigating, so a route still shipping
 * <Placeholder> can be test.fixme'd on its own while merged steps keep running
 * (fixme comments name the landing PR). For screens whose real h1 equals the
 * placeholder name in App.tsx's productRoutes — verified against the lane
 * branches — the h1 assertion is the "tolerant" one: it passes on the
 * placeholder today and on the real page after merge.
 */
test.describe("product flow", () => {
  // /sign-in is still a Placeholder on main; the real page is PR #262 (#171).
  // Drop fixme once it merges — assertions below match devin/prod-signin.
  test.fixme("sign-in offers the demo workspace and GitHub auth", async ({ page }) => {
    await gotoApp(page, "/sign-in");
    // h1 is visually hidden on the real page — assert text, not visibility.
    await expect(page.getByRole("heading", { name: "Sign in" })).toHaveText("Sign in");
    await expect(page.getByRole("heading", { name: /vendor change will break/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in with GitHub" })).toHaveAttribute(
      "href",
      "/api/auth/github",
    );
    await page.getByRole("button", { name: "Try the demo workspace" }).click();
    await expect(page).toHaveURL(/\/onboarding\/workspace$/);
  });

  // /onboarding/workspace is merged (PR #263, issue #172). On submit it routes
  // to /onboarding/client, which is still a Placeholder — the h1 is both the
  // placeholder name and the real page's heading (#174), so it stays valid.
  test("demo workspace: create routes to add-a-client", async ({ page }) => {
    await gotoApp(page, "/onboarding/workspace");
    await expect(page.getByText("Step 1 of 4")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Create your workspace" })).toBeVisible();
    await page.getByLabel("Workspace name").fill("Northlight Automation");
    await expect(page.getByText("mend.app/w/northlight-automation")).toBeVisible();
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page).toHaveURL(/\/onboarding\/client$/);
    await expect(page.getByRole("heading", { name: "Add a client" })).toBeVisible();
  });

  // /clients is still a Placeholder on main; the real list is PR #267 (#177).
  // Drop fixme once it merges — assertions match devin/prod-clients fixtures.
  test.fixme("clients lists seeded clients and opens a detail", async ({ page }) => {
    await gotoApp(page, "/clients");
    await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
    for (const name of ["Acme Gym", "Bloom Dental", "Kite SaaS"])
      await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    await page.getByRole("link", { name: /Acme Gym/ }).click();
    await expect(page).toHaveURL(/\/clients\?id=cl-acme$/);
    await expect(page.getByRole("heading", { name: "Acme Gym" })).toBeVisible();
    await expect(page.getByText("Will break on the Stripe change").first()).toBeVisible();
    await page.getByRole("link", { name: "← All clients" }).click();
    await expect(page).toHaveURL(/\/clients$/);
  });

  // /onboarding/connect is still a Placeholder; the real page is PR #318 (#175)
  // and keeps this h1 — then also expect "Step 3 of 4" and the "Connect n8n"
  // card; tighten here when it lands.
  test("connect a platform", async ({ page }) => {
    await gotoApp(page, "/onboarding/connect");
    await expect(page.getByRole("heading", { name: "Connect a platform" })).toBeVisible();
  });

  // /onboarding/scan is still a Placeholder; the real page is PR #319 (#176)
  // and keeps this h1 — then also expect "Step 4 of 4" and the phases list.
  test("first scan", async ({ page }) => {
    await gotoApp(page, "/onboarding/scan");
    await expect(page.getByRole("heading", { name: "First scan" })).toBeVisible();
  });
});
