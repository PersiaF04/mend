/**
 * Every /api route except /api/events, as one Vercel Function (Node, Fluid compute).
 * It wraps lane 8's stateless handler; nothing lives in memory between requests (#88).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { analyzeChange } from "../src/impact/analyze.ts";
import { createHandler } from "../src/server/app.ts";
import { jsonLog as log } from "../src/server/log.ts";
import { productRouter } from "../src/server/routes/product.ts";
import { EventHub } from "../src/server/sse.ts";
import { mongoStore, resolveChange } from "../src/server/store.ts";
import { wire } from "../src/server/wire.ts";
import { db } from "./_lib/mongo.ts";

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

const sha = process.env.VERCEL_GIT_COMMIT_SHA;
if (sha) process.env.MEND_GIT_SHA ??= sha;
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;

let app: Promise<Handler> | undefined;
async function build(): Promise<Handler> {
  const d = await db();
  const store = mongoStore(d);
  const ship = store.shipChange.bind(store);
  // No background watcher on Vercel: the impact analysis runs inside the request.
  store.shipChange = async (body) => {
    const shipped = await ship(body);
    await analyzeChange(d, resolveChange(body));
    return shipped;
  };
  // Same mounts as src/server/main.ts: the product API (#149) and the lanes' services (#269).
  const wired = await wire(d, { uri: process.env.MONGODB_URI, dbName: process.env.MONGODB_DB ?? "mend", log });
  return createHandler({
    store,
    hub: new EventHub(), // unused: /api/events is api/events.ts, a change stream per connection
    triggerToken: process.env.MEND_TRIGGER_TOKEN || undefined,
    corsOrigin: process.env.CORS_ORIGIN ?? (site ? `https://${site}` : undefined),
    log,
    services: wired.services,
    product: productRouter({ db: d }),
  });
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
