/**
 * Every /api route except /api/events, as one Vercel Function (Node, Fluid compute).
 * It wraps lane 8's createApi, the same API main.ts serves locally; nothing lives in
 * memory between requests (#88).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { analyzeChange } from "../src/impact/analyze.ts";
import { createApi } from "../src/server/api.ts";
import { jsonLog as log } from "../src/server/log.ts";
import { db } from "./_lib/mongo.ts";

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

const sha = process.env.VERCEL_GIT_COMMIT_SHA;
if (sha) process.env.MEND_GIT_SHA ??= sha;
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;

let app: Promise<Handler> | undefined;
async function build(): Promise<Handler> {
  const d = await db();
  const env = { ...process.env, CORS_ORIGIN: process.env.CORS_ORIGIN ?? (site ? `https://${site}` : undefined) };
  // No background watcher on Vercel: the impact analysis runs inside the request.
  const { handler } = await createApi(d, { log, env, onShip: async (change) => void (await analyzeChange(d, change)) });
  return handler;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  req.url = (req.url ?? "/").replace(/^\/api(?=\/(healthz|readyz)\b)/, "");
  try {
    app ??= build().catch((err: unknown) => ((app = undefined), Promise.reject(err)));
    return await (await app)(req, res);
  } catch (err) {
    const live = req.url.startsWith("/healthz");
    res.writeHead(live ? 200 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify(live ? { ok: true } : { ok: false, error: (err as Error).message }));
  }
}
