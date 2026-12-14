import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { EventHub } from "./sse.ts";

/** What the HTTP layer reads and writes; Mongo-backed in production, in-memory in tests. */
export interface ApiStore {
  workflows(): Promise<unknown[]>;
  impacts(): Promise<unknown[]>;
  failure(id: string): Promise<unknown | null>;
  proof(id: string): Promise<unknown | null>;
  /** Records a vendor change; the change stream on `vendor_changes` does the rest. */
  shipChange(body: unknown): Promise<{ id: string }>;
}

export interface AppOptions {
  store: ApiStore;
  hub: EventHub;
  /** Shared secret for POST /api/changes; when unset, the route is closed. */
  triggerToken?: string;
  corsOrigin?: string;
}

type Handler = (req: IncomingMessage, res: ServerResponse, param: string) => Promise<void>;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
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
  const found = (res: ServerResponse, doc: unknown) =>
    doc ? send(res, 200, doc) : send(res, 404, { error: "not found" });

  const routes: Array<[method: string, pattern: RegExp, handler: Handler]> = [
    ["GET", /^\/api\/workflows$/, async (_q, res) => send(res, 200, await store.workflows())],
    ["GET", /^\/api\/impacts$/, async (_q, res) => send(res, 200, await store.impacts())],
    ["GET", /^\/api\/failures\/([\w-]+)$/, async (_q, res, id) => found(res, await store.failure(id))],
    ["GET", /^\/api\/proofs\/([\w-]+)$/, async (_q, res, id) => found(res, await store.proof(id))],
    ["GET", /^\/api\/events$/, async (_q, res) => hub.attach(res)],
    [
      "POST",
      /^\/api\/changes$/,
      async (req, res) => {
        const auth = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
        if (!opts.triggerToken || !sameToken(auth, opts.triggerToken)) {
          return send(res, 401, { error: "bad trigger token" });
        }
        send(res, 202, await store.shipChange(await readJson(req)));
      },
    ],
  ];

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader("access-control-allow-origin", opts.corsOrigin ?? "*");
    res.setHeader("access-control-allow-headers", "content-type, authorization");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    for (const [method, pattern, handler] of routes) {
      const m = req.method === method ? pattern.exec(path) : null;
      if (!m) continue;
      try {
        return await handler(req, res, m[1] ?? "");
      } catch (err) {
        const bad = err instanceof SyntaxError || (err as Error).message === "body too large";
        return send(res, bad ? 400 : 500, { error: (err as Error).message });
      }
    }
    send(res, 404, { error: "no such route" });
  };
}
