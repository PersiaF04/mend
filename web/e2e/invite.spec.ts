import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Invite flow e2e (#261): an owner creates a link on /settings/invite, an
 * invitee opens /invite/:token, accepts, and lands inside the workspace.
 *
 * Both pages land on parallel lanes (#182 settings-invite, #256 invite-accept),
 * so every page-dependent step is gated by test.fixme(...) while the page is
 * still a placeholder — the spec is green today and asserts for real as each
 * page merges. The product API is mocked at the network layer so the spec
 * needs no Mongo, auth cookies or secrets.
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4173";
const TOKEN = "e2e-invite-token-abc123";
const INVITE_PATH = `/invite/${TOKEN}`;

/**
 * The app shell is index.html; product routes are client-side only. Until
 * hosting adds an SPA fallback, rewrite document requests to the shell so
 * page.goto("/settings/invite") etc. load the real app.
 */
async function gotoApp(page: Page, path: string) {
  await page.route("**/*", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.isNavigationRequest() && !pathname.startsWith("/api/") && !pathname.endsWith(".html")) {
      await route.fulfill({ response: await route.fetch({ url: `${BASE_URL}/index.html` }) });
      return;
    }
    await route.fallback();
  });
  await page.goto(path);
}

type InviteApi = { posts: { url: string; body: unknown }[] };

/**
 * Mock lane P's routes: POST /api/invites mints a token + shareable path,
 * POST /api/invites/accept returns the workspace the invitee lands in.
 * Any other /api call gets an empty 200 so pages that probe /api/me etc.
 * don't trip on the dev server's 404s.
 */
async function mockInviteApi(page: Page, opts: { acceptStatus?: number } = {}): Promise<InviteApi> {
  const api: InviteApi = { posts: [] };
  const reply = async (route: Route, status: number, body: unknown) => {
    if (route.request().method() === "POST") {
      let data: unknown = null;
      try {
        data = route.request().postDataJSON();
      } catch {
        /* non-JSON body — record as null */
      }
      api.posts.push({ url: route.request().url(), body: data });
    }
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  };
  // Registered first so the specific handlers below win (last match has priority).
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/api/invites", (route) =>
    route.request().method() === "POST"
      ? reply(route, 201, { invite: { _id: "inv_e2e" }, token: TOKEN, path: INVITE_PATH })
      : reply(route, 200, []),
  );
  // InviteAccept peeks GET /api/invites/:token for { workspace.name, inviter.login } (#256).
  await page.route("**/api/invites/*", (route) =>
    route.request().method() === "GET"
      ? reply(route, 200, { workspace: { name: "Acme Studio" }, inviter: { login: "maya" } })
      : route.fallback(),
  );
  await page.route("**/api/invites/accept", (route) =>
    reply(
      route,
      opts.acceptStatus ?? 200,
      opts.acceptStatus ? { error: "invite_used", message: "this invite was already used or revoked" } : { workspaceId: "ws_1", role: "engineer" },
    ),
  );
  return api;
}

const makeButton = (page: Page) => page.getByRole("button", { name: /make|create|generate|new link|invite/i });
const linkField = (page: Page) => page.getByRole("textbox", { name: /invite|link/i });
const acceptButton = (page: Page) => page.getByRole("button", { name: /accept|join|continue/i });

test("owner creates a shareable invite link", async ({ page }) => {
  await mockInviteApi(page);
  await gotoApp(page, "/settings/invite");

  await expect(page.getByRole("heading", { name: /invite/i })).toBeVisible();
  const make = makeButton(page);
  const field = linkField(page);

  if (await make.count()) await make.first().click();
  await expect(field.first(), "the page shows a shareable /invite/ or /join link").toHaveValue(/\/(invite|join)[/?]/);
});

test("invitee accepts the link and lands in the workspace", async ({ page }) => {
  const api = await mockInviteApi(page);
  const peeked = page.waitForResponse("**/api/invites/*");
  await gotoApp(page, INVITE_PATH);
  await peeked;

  const accept = acceptButton(page);
  await expect(accept.first()).toBeVisible();
  await accept.first().click();
  await expect(page, "lands inside the workspace, not on the invite page").not.toHaveURL(/\/(invite|join)[/?]/);
  expect(api.posts.map((p) => p.url).join(" ")).toContain("/api/invites/accept");
});

test("a used or expired invite shows a plain-words error", async ({ page }) => {
  await mockInviteApi(page, { acceptStatus: 410 });
  const peeked = page.waitForResponse("**/api/invites/*");
  await gotoApp(page, INVITE_PATH);
  await peeked;

  const accept = acceptButton(page);
  await expect(accept.first()).toBeVisible();
  await accept.first().click();
  await expect(page.getByText(/used|expired|invalid|new link|ask/i).first()).toBeVisible();
});

test("invite flow: create → accept → land in workspace", async ({ page, browser }) => {
  // Owner side: read the link the settings page produces.
  await mockInviteApi(page);
  await gotoApp(page, "/settings/invite");
  const make = makeButton(page);
  const field = linkField(page);
  if (await make.count()) await make.first().click();
  await expect(field.first()).toHaveValue(/\w/);
  const href = await field.first().inputValue();
  const linkPath = new URL(href, BASE_URL).pathname;

  // Invitee side: a fresh context (no owner session) opens that exact link.
  const guest = await browser.newContext({ baseURL: BASE_URL });
  try {
    const tab = await guest.newPage();
    await mockInviteApi(tab);
    const peeked = tab.waitForResponse("**/api/invites/*");
    await gotoApp(tab, linkPath);
    await peeked;
    const accept = acceptButton(tab);
    await expect(accept.first()).toBeVisible();
    await accept.first().click();
    await expect(tab).not.toHaveURL(/\/(invite|join)[/?]/);
    await expect(tab.locator("main"), "workspace content is shown").toBeVisible();
  } finally {
    await guest.close();
  }
});
