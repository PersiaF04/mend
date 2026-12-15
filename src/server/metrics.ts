/**
 * GET /api/metrics (#537): Atlas-kept counters and histograms (src/obs/metrics.ts) as
 * Prometheus text. Closed (404) unless MEND_METRICS_TOKEN is set; a wrong bearer is 401.
 * With the token set, each request also records a counter and a duration, fire-and-forget.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Db } from "mongodb";
import { record, scrape } from "../obs/metrics.ts";
import { hasToken } from "./caller.ts";

/** Low-cardinality route label: the first two segments, e.g. /api/incidents. */
export const routeLabel = (path: string) => path.split("/").slice(0, 3).join("/") || "/";

export function metricsRoutes(deps: { db: Db; env?: NodeJS.ProcessEnv }) {
  const env = deps.env ?? process.env;
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    if (path !== "/api/metrics" || req.method !== "GET") return false;
    const token = env.MEND_METRICS_TOKEN || undefined;
    if (!token) return void res.writeHead(404, { "content-type": "application/json" }).end('{"error":"no such route"}'), true;
    if (!hasToken(req, token)) return void res.writeHead(401, { "content-type": "application/json", "www-authenticate": "Bearer" }).end('{"error":"bad metrics token"}'), true;
    const body = await scrape(deps.db);
    res.writeHead(200, { "content-type": "text/plain; version=0.0.4; charset=utf-8", "cache-control": "no-store" }).end(body);
    return true;
  };
}

/** Records `http_requests_total` and `http_request_duration_ms` once the response is sent; a no-op without the token. */
export function recordRequests(deps: { db: Db; env?: NodeJS.ProcessEnv }) {
  const env = deps.env ?? process.env;
  return (req: IncomingMessage, res: ServerResponse): void => {
    if (!env.MEND_METRICS_TOKEN) return;
    const path = new URL(req.url ?? "/", "http://mend").pathname;
    if (path === "/api/events" || path === "/api/metrics") return; // a stream and the scrape itself
    const started = Date.now();
    res.on("finish", () => {
      const labels = { method: req.method ?? "GET", route: routeLabel(path), status: String(res.statusCode) };
      void record(deps.db, [
        { kind: "counter", name: "mend_http_requests_total", labels },
        { kind: "histogram", name: "mend_http_request_duration_ms", labels: { method: labels.method, route: labels.route }, ms: Date.now() - started },
      ]);
    });
  };
}
