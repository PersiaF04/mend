import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { allowedOrigin, caller, hasToken } from "./caller.ts";
import { versionInfo } from "../version.ts";
import { jsonLog, type Logger } from "./log.ts";
import { HttpError, serviceRoutes, type Route, type Services } from "./routes.ts";
import type { EventHub } from "./sse.ts";

/** What the HTTP layer reads and writes; Mongo-backed in production, in-memory in tests. */
export interface ApiStore {
  /** Reads take the caller's workspace (#291); undefined (the trigger token) reads every workspace. */
  workflows(ws?: string): Promise<unknown[]>;
  /** Impacts, optionally for one change (`GET /api/impacts?changeId=`). */
  impacts(filter?: { changeId?: string; ws?: string }): Promise<unknown[]>;
  /** The vendor change an impact's `changeId` names (`GET /api/changes/:id`). */
  change?(id: string): Promise<unknown | null>;
  failure(id: string, ws?: string): Promise<unknown | null>;
  proof(id: string, ws?: string): Promise<unknown | null>;
  /** The fix-memory query recorded when the incident matched (#667); by change or failure id. */
  memory?(incidentId: string, ws?: string): Promise<unknown | null>;
  /** Records a vendor change; the change stream on `vendor_changes` does the rest. */
  shipChange(body: unknown): Promise<{ id: string }>;
  /** Throws when the database is unreachable; backs /readyz. */
  ping(): Promise<void>;
}

export interface AppOptions {
  store: ApiStore;
  hub: EventHub;
  /** Shared secret for POST /api/changes; when unset, the route is closed. */
  triggerToken?: string;
  /** The one cross-origin caller allowed (exact match); unset means same-origin only. Never `*`. */
  corsOrigin?: string;
  env?: NodeJS.ProcessEnv;
  log?: Logger;
  /** Other lanes' services; a missing one answers 501. */
  services?: Services;
  /** The product API (#149, src/server/routes/product.ts); returns false for paths it doesn't own. */
  product?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
  /** Abuse protection (#349, src/server/ratelimit): resolves true once it has answered 429. */
  limit?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
}


function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new Error("body too large");
  }
  return raw ? JSON.parse(raw) : {};
}

export function createHandler(opts: AppOptions) {
  const { store, hub } = opts;
  const log = opts.log ?? jsonLog;
  const found = (res: ServerResponse, doc: unknown) =>
    doc ? send(res, 200, doc) : send(res, 404, { error: "not found" });

  const authorized = (req: IncomingMessage) => hasToken(req, opts.triggerToken);
  /** Session or trigger token, else 401. Returns the signed-in login, or null for the token. */
  const guard = (req: IncomingMessage): string | null => {
    const who = caller(req, opts.triggerToken, opts.env);
    if (!who) throw new HttpError(401, "sign in first");
    return who.kind === "session" ? who.login : null;
  };
  /** The session's workspace, or undefined for the trigger token (#291). */
  const ws = (req: IncomingMessage): string | undefined => {
    const who = caller(req, opts.triggerToken, opts.env);
    return who?.kind === "session" ? who.ws : undefined;
  };
  const PUBLIC = /^\/(healthz|readyz|api\/version|api\/slack\/interactions|api\/approvals\/phone)$/;

  const routes: Route[] = [
    ["GET", /^\/api\/workflows$/, async (req, res) => send(res, 200, await store.workflows(ws(req)))],
    ["GET", /^\/healthz$/, async (_q, res) => send(res, 200, { ok: true })],
    [
      "GET",
      /^\/readyz$/,
      async (_q, res) => {
        try {
          await store.ping();
          send(res, 200, { ok: true });
        } catch (err) {
          log("error", "readyz", { error: (err as Error).message });
          send(res, 503, { ok: false, error: "database unreachable" });
        }
      },
    ],
    ["GET", /^\/api\/version$/, async (_q, res) => send(res, 200, versionInfo())],
    [
      "GET",
      /^\/api\/impacts$/,
      async (req, res) => {
        const changeId = new URL(req.url ?? "/", "http://mend").searchParams.get("changeId") ?? undefined;
        const scope = ws(req);
        send(res, 200, await store.impacts({ ...(changeId ? { changeId } : {}), ...(scope ? { ws: scope } : {}) }));
      },
    ],
    ["GET", /^\/api\/failures\/([\w-]+)$/, async (req, res, id) => found(res, await store.failure(id, ws(req)))],
    ["GET", /^\/api\/proofs\/([\w-]+)$/, async (req, res, id) => found(res, await store.proof(id, ws(req)))],
    ["GET", /^\/api\/incidents\/([\w.-]+)\/memory$/, async (req, res, id) => found(res, await store.memory?.(id, ws(req)))],
    ["GET", /^\/api\/changes\/([\w.-]+)$/, async (req, res, id) => found(res, await store.change?.(id))],
    ["GET", /^\/api\/events$/, async (_q, res) => hub.attach(res)],
    [
      "POST",
      /^\/api\/changes$/,
      async (req, res) => {
        if (!authorized(req)) return send(res, 401, { error: "bad trigger token" });
        send(res, 202, await store.shipChange(await readJson(req)));
      },
    ],
    [
      "POST",
      /^\/api\/changes\/([\w.-]+)\/ship$/,
      async (req, res, id) => {
        if (!authorized(req)) return send(res, 401, { error: "bad trigger token" });
        send(res, 202, await store.shipChange({ _id: id }));
      },
    ],
    ...serviceRoutes(opts.services ?? {}, { send, readJson, guard, ws }),
  ];

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const origin = allowedOrigin(req, opts.corsOrigin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-expose-headers", "retry-after");
    if (origin) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-credentials", "true");
      res.setHeader("access-control-allow-headers", "content-type, authorization");
      res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    }
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    // One id per request, in every log line and on the response, so a 500 is one grep away (#163).
    const sent = req.headers["x-request-id"];
    const reqId = (typeof sent === "string" && /^[\w.:-]{1,128}$/.test(sent) && sent) || randomUUID();
    res.setHeader("x-request-id", reqId);
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    const started = Date.now();
    res.on("finish", () => {
      if (path === "/healthz" || path === "/api/events") return;
      log(res.statusCode >= 500 ? "error" : "info", "request", { reqId, method: req.method, path, status: res.statusCode, ms: Date.now() - started });
    });
    if (opts.limit && (await opts.limit(req, res))) return;
    if (opts.product && (await opts.product(req, res))) return;
    for (const [method, pattern, handler] of routes) {
      const m = req.method === method ? pattern.exec(path) : null;
      if (!m) continue;
      try {
        if (!PUBLIC.test(path)) guard(req);
        return await handler(req, res, m[1] ?? "");
      } catch (err) {
        if (err instanceof HttpError) return send(res, err.status, { error: err.message });
        if ((err as Error).name === "UnknownIncident") return send(res, 404, { error: (err as Error).message });
        if ((err as Error).name === "AlreadyDecided") return send(res, 409, { error: (err as Error).message });
        const bad = err instanceof SyntaxError || (err as Error).name === "ZodError" || (err as Error).message === "body too large";
        if (bad) return send(res, 400, { error: (err as Error).message });
        log("error", "unhandled", { reqId, method: req.method, path, error: (err as Error).message, stack: (err as Error).stack });
        return send(res, 500, { error: "something went wrong", reqId });
      }
    }
    send(res, 404, { error: "no such route" });
  };
}
