/**
 * The product API (#149): auth, workspaces, members, clients, connections, audit.
 * Stateless per #88: every request reads its session from the signed cookie and its
 * data from Atlas. Mounted by lane 8's handler via `AppOptions.product`.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Db } from "mongodb";
import { z } from "zod";
import type { Member, Role } from "../../core/types.ts";
import { githubRoutes } from "../../auth/github.ts";
import { authRoutes } from "../../auth/routes.ts";
import { auditRoutes } from "../../product/audit-routes.ts";
import { requireRole, requireSession, sessionSecret, type Session } from "../../auth/session.ts";
import { ensureProductIndexes, productCollections } from "../../product/db.ts";
import { DEMO_USER } from "../../product/demo.ts";
import { HttpError, sendError } from "../../product/http.ts";
import { rateLimit } from "../../product/ratelimit.ts";
import { resolveAll, type Resolve } from "../../product/ssrf.ts";
import { clientRoutes } from "../../product/clients.ts";
import { connectionRoutes } from "../../product/connections.ts";
import { inviteRoutes } from "../../product/invites.ts";
import { lifecycleRoutes } from "../../product/lifecycle/routes.ts";
import { shareRoutes } from "../../share/routes.ts";
import { workspaceRoutes } from "../../product/workspaces.ts";
import { notificationSettingsRoutes } from "../../notify/settings.ts";

export interface ProductDeps {
  db: Db;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch; // GitHub and platform calls; faked in tests
  resolve?: Resolve; // DNS for the outbound SSRF guard; faked in tests
  now?: () => Date;
}

export interface Ctx extends Required<ProductDeps> {
  req: IncomingMessage;
  res: ServerResponse;
  params: string[];
  url: URL;
  /** The parsed JSON body; a 400 with zod's issues when it doesn't match. */
  body<T>(schema: z.ZodType<T>): Promise<T>;
  /** The session and its member row, with at least `min` role; the demo user is read-only here. */
  auth(min?: Role): Promise<{ session: Session; member: Member }>;
}

export type Route = [method: string, pattern: RegExp, handler: (ctx: Ctx) => Promise<void>];

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new HttpError(413, "body_too_large", "body over 64 KB");
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new HttpError(400, "invalid_json", "body is not JSON"); }
}

export function productRouter(deps: ProductDeps) {
  const env = deps.env ?? process.env;
  const routes: Route[] = [...authRoutes, ...githubRoutes, ...workspaceRoutes, ...inviteRoutes, ...clientRoutes, ...connectionRoutes, ...auditRoutes, ...notificationSettingsRoutes, ...lifecycleRoutes, ...shareRoutes];
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://mend");
    for (const [method, pattern, handler] of routes) {
      const m = req.method === method ? pattern.exec(url.pathname) : null;
      if (!m) continue;
      const ctx: Ctx = {
        req, res, url, env, db: deps.db, params: m.slice(1), fetch: deps.fetch ?? fetch, resolve: deps.resolve ?? resolveAll, now: deps.now ?? (() => new Date()),
        async body(schema) {
          const parsed = schema.safeParse(await readJson(req));
          if (!parsed.success) throw Object.assign(new HttpError(400, "invalid_body", z.prettifyError(parsed.error)), { issues: parsed.error.issues });
          return parsed.data;
        },
        async auth(min = "viewer") {
          const session = requireSession(req, sessionSecret(env));
          const member = await productCollections(deps.db).members.findOne({ workspaceId: session.ws, userId: session.uid });
          requireRole(member?.role, min);
          if (session.uid === DEMO_USER && min !== "viewer") throw new HttpError(403, "demo_read_only", "the demo workspace is read-only; sign in with GitHub to make changes");
          return { session, member: member as Member };
        },
      };
      try {
        await ensureProductIndexes(deps.db);
        if (req.method !== "GET") await rateLimit(deps.db, req, env.MEND_SESSION_SECRET);
        await handler(ctx);
      } catch (err) {
        if (!(err instanceof HttpError)) console.error(JSON.stringify({ level: "error", msg: "product route failed", path: url.pathname, error: (err as Error).message }));
        sendError(res, err);
      }
      return true;
    }
    return false;
  };
}
