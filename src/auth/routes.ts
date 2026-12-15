/** Sign-in routes (#149): who am I, the demo workspace, sign out. GitHub OAuth is in github.ts. */
import { FakeVoyage } from "../adapters/fakes.ts";
import { voyageFromEnv } from "../adapters/voyage.ts";
import { refreshDemoRuns } from "../demo/history.ts";
import { ensureDemoPipeline } from "../demo/reset.ts";
import type { Route } from "../product/route.ts";
import type { Member, Workspace } from "../core/types.ts";
import { PRODUCT, productCollections } from "../product/db.ts";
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
      // One round trip (lane V): the memberships and their workspaces in a single $lookup, not find then find.
      const mine = await productCollections(db).members.aggregate<{ role: Member["role"]; w: Workspace }>([
        { $match: { userId: s.uid } },
        { $limit: 100 },
        { $lookup: { from: PRODUCT.workspaces, localField: "workspaceId", foreignField: "_id", as: "w" } },
        { $unwind: "$w" },
        { $project: { _id: 0, role: 1, w: 1 } },
      ]).toArray();
      const current = mine.find((m) => m.w._id === s.ws);
      sendJson(res, 200, {
        user: { id: s.uid, login: s.login, demo: s.uid === DEMO_USER },
        workspace: current?.w ?? null,
        role: current?.role ?? null,
        workspaces: mine.map(({ w, role }) => ({ _id: w._id, name: w.name, slug: w.slug, role })),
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
