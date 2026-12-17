/**
 * Sign in with GitHub (#149): the OAuth web flow, with a random `state` kept in a
 * short-lived signed cookie (CSRF protection), then a session for "github:<id>".
 * Env: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET. The OAuth app's callback URL is
 * https://<host>/api/auth/github/callback. When the app answers on more than one
 * address, set GITHUB_CALLBACK_URL to the OAuth app's exact callback: /start then
 * moves the visitor to that host first, so the state cookie is set where GitHub
 * sends them back (a cookie on another host was the "sign-in expired" error).
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Ctx, Route } from "../product/route.ts";
import { productCollections } from "../product/db.ts";
import { HttpError } from "../product/http.ts";
import { cookieHeader, issueSession, readCookie, sessionSecret, sign, verify } from "./session.ts";

const STATE = "mend_oauth_state";
const STATE_TTL = 600;

function config(env: NodeJS.ProcessEnv) {
  const id = env.GITHUB_CLIENT_ID;
  const secret = env.GITHUB_CLIENT_SECRET;
  if (!id || !secret) throw new HttpError(503, "github_not_configured", "GitHub sign-in isn't set up yet; try the demo workspace");
  return { id, secret };
}

function redirect(ctx: Ctx, location: string, cookies: string[]): void {
  ctx.res.writeHead(302, { location, "set-cookie": cookies, "cache-control": "no-store" });
  ctx.res.end();
}

async function githubUser(ctx: Ctx, code: string): Promise<{ id: number; login: string }> {
  const { id, secret } = config(ctx.env);
  const tokenRes = await ctx.fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: secret, code }),
  });
  const token = ((await tokenRes.json().catch(() => ({}))) as { access_token?: string }).access_token;
  if (!tokenRes.ok || !token) throw new HttpError(502, "github_failed", "GitHub didn't accept the sign-in; try again");
  const userRes = await ctx.fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "mend" },
  });
  const user = (await userRes.json().catch(() => ({}))) as { id?: number; login?: string };
  if (!userRes.ok || typeof user.id !== "number" || !user.login) throw new HttpError(502, "github_failed", "couldn't read your GitHub profile");
  return { id: user.id, login: user.login };
}

const sameState = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const githubRoutes: Route[] = [
  // Old links and bookmarks point at /api/auth/github (#858): send them on to /start, query and all.
  ["GET", /^\/api\/auth\/github\/?$/, async (ctx) => redirect(ctx, `/api/auth/github/start${ctx.url.search}`, [])],
  [
    "GET",
    /^\/api\/auth\/github\/start$/,
    async (ctx) => {
      const { id } = config(ctx.env);
      const callback = ctx.env.GITHUB_CALLBACK_URL ? new URL(ctx.env.GITHUB_CALLBACK_URL) : null;
      // First hop, lower-cased like URL.host, so the callback host itself never redirects to itself.
      const host = String(ctx.req.headers["x-forwarded-host"] ?? ctx.req.headers.host ?? "").split(",")[0].trim().toLowerCase();
      if (callback && host && callback.host !== host) return redirect(ctx, `${callback.origin}/api/auth/github/start${ctx.url.search}`, []);
      const state = randomBytes(24).toString("base64url");
      const signed = sign({ state, exp: Math.floor(ctx.now().getTime() / 1000) + STATE_TTL }, sessionSecret(ctx.env), "oauth_state");
      const q = new URLSearchParams({ client_id: id, scope: "read:user", state, allow_signup: "true" });
      if (callback) q.set("redirect_uri", callback.href);
      redirect(ctx, `https://github.com/login/oauth/authorize?${q}`, [cookieHeader(STATE, signed, STATE_TTL)]);
    },
  ],
  [
    "GET",
    /^\/api\/auth\/github\/callback$/,
    async (ctx) => {
      const secret = sessionSecret(ctx.env);
      const raw = readCookie(ctx.req, STATE);
      const saved = raw ? verify<{ state: string; exp: number }>(raw, secret, "oauth_state") : null;
      const given = ctx.url.searchParams.get("state") ?? "";
      const code = ctx.url.searchParams.get("code");
      if (!saved || saved.exp * 1000 < ctx.now().getTime() || !sameState(given, saved.state) || !code) {
        // A person, not a script, lands here: send them to the sign-in page to say so and try again.
        return redirect(ctx, "/sign-in?error=github", [cookieHeader(STATE, "", 0)]);
      }
      const user = await githubUser(ctx, code);
      const uid = `github:${user.id}`;
      const [first] = await productCollections(ctx.db).members.find({ userId: uid }).sort({ joinedAt: 1 }).limit(1).toArray();
      redirect(ctx, first ? "/" : "/onboarding/workspace", [
        cookieHeader(STATE, "", 0),
        issueSession({ uid, login: user.login, ws: first?.workspaceId ?? "" }, secret),
      ]);
    },
  ],
];
