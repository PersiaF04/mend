/**
 * The whole HTTP API over one Atlas database, built the same way for a local run
 * (`main.ts`, which adds listen()) and for Vercel (`api/[...path].ts`), so both serve
 * the same routes: the demo path, the services and the product API (#88, #149).
 * Stateless: config comes from env only, and every piece of state lives in Atlas.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Db } from "mongodb";
import { COLLECTIONS } from "../core/db.ts";
import type { VendorChange } from "../core/types.ts";
import { alertOnFailure, mongoAlertDeps } from "../notify/dispatch.ts";
import { recordIngest } from "../obs/stages.ts";
import { monitorDb, withServerTiming } from "../obs/timing.ts";
import { createHandler } from "./app.ts";
import { sendApiError } from "./errors.ts";
import { n8nWebhook } from "./ingest.ts";
import { metricsRoutes, recordRequests } from "./metrics.ts";
import type { Logger } from "./log.ts";
import { createLimiter, mongoCounter, type CounterStore } from "./ratelimit/index.ts";
import { productRouter } from "./routes/product.ts";
import { enqueue, runOnce, waitUntil } from "./jobs.ts";
import { investigateBreak } from "../investigate/live.ts";
import { EventHub } from "./sse.ts";
import { mongoStore } from "./store.ts";
import { stageRoutes } from "./stage.ts";
import { vendorRoutes } from "./vendor.ts";
import { wire } from "./wire.ts";

export interface ApiOptions {
  log: Logger;
  env?: NodeJS.ProcessEnv;
  dbName?: string;
  /** The local-dev SSE fan-out; on Vercel /api/events is a change stream per connection instead. */
  hub?: EventHub;
  /** Runs once a change is shipped and written. Locally the change stream does this, so it is unset. */
  onShip?(change: VendorChange, wired: Awaited<ReturnType<typeof wire>>): Promise<void>;
  /** Wiring override for tests. */
  wire?: typeof wire;
  /** Where the rate limiter counts (#349); Atlas TTL documents unless a test passes memoryCounter(). */
  counter?: CounterStore;
}

export async function createApi(db: Db, opts: ApiOptions) {
  const env = opts.env ?? process.env;
  const wired = await (opts.wire ?? wire)(db, { uri: env.MONGODB_URI, dbName: opts.dbName ?? env.MONGODB_DB ?? "mend", env, log: opts.log });
  const onShip = opts.onShip;
  // Per-route limits (#349), fail-open; MEND_RATELIMIT=0 turns them off. Routes no policy names never count.
  const limit = createLimiter({ store: opts.counter ?? mongoCounter(db), env });
  const app = createHandler({
    store: mongoStore(db, onShip && { onShip: (change) => onShip(change, wired) }),
    hub: opts.hub ?? new EventHub(),
    triggerToken: env.MEND_TRIGGER_TOKEN || undefined,
    corsOrigin: env.CORS_ORIGIN,
    env,
    log: opts.log,
    services: wired.services,
    product: productRouter({ db, env }),
    limit,
  });
  // n8n's Error Trigger authenticates with its own shared secret, so it is served before the app's guards.
  // A silent break (#637) runs the change's job the way a shipped change does: queued once, run once.
  const onBreak = async (change: VendorChange, ingest?: { startedAt: Date; endedAt: Date }, brk?: { failureId: string; fieldPath?: string }) => {
    // Every bad alert reports in; only the first opens the incident (the demo vendor's reset clears it).
    if (await db.collection<{ _id: string }>(COLLECTIONS.incidents).findOne({ _id: change._id })) return;
    if ((await enqueue(db, change._id)) === "running") return;
    // #951: that first report also sends AutoCua to the changelog, detached so the 202 doesn't wait.
    if (brk?.fieldPath) waitUntil(investigateBreak(db, { failureId: brk.failureId, fieldPath: brk.fieldPath, change }, { env, log: opts.log }));
    if (ingest) await recordIngest(db, change._id, ingest); // the stage timings' ingest (#538); never throws
    if (onShip) return onShip(change, wired);
    await runOnce(db, change, async (c) => void (await wired.orchestrator.onChange(c)));
  };
  // The "new break detected" alert (#372) goes out after the 202, kept alive on Vercel by waitUntil.
  const onFailure = alertOnFailure(db, mongoAlertDeps(db, env, opts.log), waitUntil);
  const webhook = n8nWebhook({ db, env, log: opts.log, onBreak, onFailure });
  // Mend's demo vendor (#637) is public like any vendor API; its admin toggle has its own token.
  const vendor = vendorRoutes({ db, env });
  const stage = stageRoutes({ db, env });
  const metrics = metricsRoutes({ db, env });
  const recordRequest = recordRequests({ db, env });
  monitorDb(db.client);
  const handler = withServerTiming(async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    recordRequest(req, res);
    try {
      if (await metrics(req, res)) return;
      // The n8n webhook is served before the app, so ingest is limited here; the app limits everything else.
      if (req.url?.startsWith("/api/ingest") && (await limit(req, res))) return void opts.log("warn", "rate limited", { path: req.url });
      if (!(await webhook(req, res)) && !(await vendor(req, res)) && !(await stage(req, res))) await app(req, res);
    } catch (err) {
      // Last resort (#858): a throw from a route served before the app's own catch is a JSON 500, not a crash.
      opts.log("error", "unhandled", { method: req.method, path: req.url, error: (err as Error).message, stack: (err as Error).stack });
      sendApiError(res, 500, "something went wrong on our side; try again in a moment");
    }
  });
  return { handler, wired };
}
