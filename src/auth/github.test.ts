import { test } from "node:test";
import assert from "node:assert/strict";
import { SECRET_ENV, startProduct, TEST_URI } from "../product/testkit.ts";

const skip = !TEST_URI && "MONGODB_TEST_URI not set";
const env = { ...SECRET_ENV, GITHUB_CLIENT_ID: "Iv1.test", GITHUB_CLIENT_SECRET: "gh-secret" };

/** A fake GitHub: accepts code "good", returns user 42 "persia". */
const seen: string[] = [];
const fakeGitHub: typeof fetch = async (input, init) => {
  const url = String(input);
  seen.push(url);
  if (url === "https://github.com/login/oauth/access_token") {
    const { code, client_secret } = JSON.parse(String(init?.body));
    assert.equal(client_secret, "gh-secret");
    return Response.json(code === "good" ? { access_token: "gho_x" } : { error: "bad_verification_code" });
  }
  if (url === "https://api.github.com/user") return Response.json({ id: 42, login: "persia" });
  return new Response("not found", { status: 404 });
};

test("GitHub OAuth: start sets a state cookie, callback checks it and signs in", { skip }, async () => {
  const p = await startProduct({ env, fetch: fakeGitHub });
  try {
    const start = await p.call("GET", "/api/auth/github/start");
    assert.equal(start.status, 302);
    const auth = new URL(start.location ?? "");
    assert.equal(auth.origin + auth.pathname, "https://github.com/login/oauth/authorize");
    const state = auth.searchParams.get("state") ?? "";
    assert.ok(state.length >= 32 && start.cookie?.startsWith("mend_oauth_state="));

    // CSRF: no state cookie, or a state that doesn't match it, is refused before GitHub is called.
    // Refused to the sign-in page, which says so in words, never raw JSON.
    assert.equal((await p.call("GET", `/api/auth/github/callback?code=good&state=${state}`)).location, "/sign-in?error=github");
    assert.equal((await p.call("GET", "/api/auth/github/callback?code=good&state=forged", undefined, start.cookie)).location, "/sign-in?error=github");
    assert.equal(seen.length, 0);

    assert.equal((await p.call("GET", `/api/auth/github/callback?code=bad&state=${state}`, undefined, start.cookie)).status, 502);
    const done = await p.call("GET", `/api/auth/github/callback?code=good&state=${state}`, undefined, start.cookie);
    assert.equal(done.status, 302);
    assert.equal(done.location, "/onboarding/workspace", "a new user has no workspace yet: straight to creating one (/onboarding has no page)");
    assert.ok(done.cookies.includes("mend_oauth_state="), "the state cookie is cleared");
    const me = await p.call("GET", "/api/me", undefined, done.cookie);
    assert.deepEqual([me.json.user.id, me.json.user.login, me.json.workspace], ["github:42", "persia", null]);
  } finally {
    await p.close();
  }
});

test("GITHUB_CALLBACK_URL: /start on another host moves there first, then asks for that callback", { skip }, async () => {
  const p = await startProduct({ env: { ...env, GITHUB_CALLBACK_URL: "https://mend.example/api/auth/github/callback" }, fetch: fakeGitHub });
  try {
    const away = await p.call("GET", "/api/auth/github/start?next=/clients");
    assert.equal(away.location, "https://mend.example/api/auth/github/start?next=/clients");
    assert.equal(away.cookie, undefined, "no state cookie on the wrong host");
  } finally {
    await p.close();
  }
});

test("GitHub sign-in without config is a clear 503", { skip }, async () => {
  const p = await startProduct();
  try {
    const r = await p.call("GET", "/api/auth/github/start");
    assert.deepEqual([r.status, r.json.error.code], [503, "github_not_configured"]);
  } finally {
    await p.close();
  }
});

test("#858: GET /api/auth/github redirects to /start, keeping the query", { skip }, async () => {
  const p = await startProduct({ env, fetch: fakeGitHub });
  try {
    for (const path of ["/api/auth/github", "/api/auth/github/"]) {
      const r = await p.call("GET", path);
      assert.deepEqual([r.status, r.location], [302, "/api/auth/github/start"]);
    }
    assert.equal((await p.call("GET", "/api/auth/github?next=%2Fclients")).location, "/api/auth/github/start?next=%2Fclients");
    assert.equal((await p.call("POST", "/api/auth/github")).status, 404, "GET only");
  } finally {
    await p.close();
  }
});
