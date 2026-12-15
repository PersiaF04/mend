/** Sign-in routes (#149): who am I, the demo workspace, sign out. GitHub OAuth is in github.ts. */
import { FakeVoyage } from "../adapters/fakes.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { refreshDemoRuns } from "../demo/history.ts";
import { ensureDemoPipeline } from "../demo/reset.ts";
import type { Route } from "../product/route.ts";
import { productCollections } from "../product/db.ts";
import { DEMO_USER } from "../product/demo.ts";
import { seedDemoProduct } from "../product/seed.ts";
import { sendJson } from "../product/http.ts";
import { clearSession, DEMO_TTL, issueSession, requireSession, sessionSecret } from "./session.ts";

export const authRoutes: Route[] = [
  ["GET", /^\/api\/auth\/providers$/, async ({ res, env }) =>
    sendJson(res, 200, { github: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET), demo: env.MEND_DEMO_SIGNIN !== "0" })],
  [
    "GET",
    /^\/api\/me$/,
    async ({ req, res, db, env }) => {
      const s = requireSession(req, sessionSecret(env));
      const { members, workspaces } = productCollections(db);
      const mine = await members.find({ userId: s.uid }).limit(100).toArray();
      const spaces = await workspaces.find({ _id: { $in: mine.map((m) => m.workspaceId) } }).toArray();
      const current = spaces.find((w) => w._id === s.ws) ?? null;
      sendJson(res, 200, {
        user: { id: s.uid, login: s.login, demo: s.uid === DEMO_USER },
        workspace: current,
        role: mine.find((m) => m.workspaceId === s.ws)?.role ?? null,
        workspaces: spaces.map((w) => ({ _id: w._id, name: w.name, slug: w.slug, role: mine.find((m) => m.workspaceId === w._id)?.role })),
      });
    },
  ],
  [
    "POST",
    /^\/api\/auth\/demo$/,
    async ({ res, db, env, now }) => {
      if (env.MEND_DEMO_SIGNIN === "0") return sendJson(res, 404, { error: { code: "demo_disabled", message: "demo sign-in is off" } });
      const secret = sessionSecret(env);
      const ws = await seedDemoProduct(db, env);
      // Workflows, runs and the Stripe change, once per fresh Atlas; never blocks the sign-in.
      await ensureDemoPipeline(db, voyageFromEnv(env) ?? new FakeVoyage()).catch((err: Error) =>
        console.error(JSON.stringify({ level: "warn", msg: "demo pipeline seed failed", error: err.message })));
      // The run history, relative to now (#723): a no-op while the newest seeded run is under 5 minutes old.
      await refreshDemoRuns(db, now()).catch((err: Error) =>
        console.error(JSON.stringify({ level: "warn", msg: "demo history refresh failed", error: err.message })));
      const cookie = issueSession({ uid: DEMO_USER, login: "demo", ws: ws._id }, secret, DEMO_TTL);
      sendJson(res, 200, { workspace: ws }, { "set-cookie": cookie });
    },
  ],
  ["POST", /^\/api\/auth\/signout$/, async ({ res }) => sendJson(res, 200, { ok: true }, { "set-cookie": clearSession() })],
];
