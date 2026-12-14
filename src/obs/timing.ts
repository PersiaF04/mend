/**
 * Per-request timings for the Server-Timing header (#535): `db`, `embed` and `total`.
 * A request runs inside an AsyncLocalStorage context; `timed()` and the Mongo command
 * monitor add to it, and the header is written just before the response head goes out.
 * Stateless: nothing outlives the request.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { MongoClient } from "mongodb";

export type Metric = "db" | "embed";
export type Timings = Record<Metric, number>;

const store = new AsyncLocalStorage<Timings>();

/** Milliseconds since `start` (a performance.now() value). */
const since = (start: number) => performance.now() - start;

/** Adds `ms` to the current request's `metric`; a no-op outside a request. */
export function addTiming(metric: Metric, ms: number): void {
  const t = store.getStore();
  if (t) t[metric] += ms;
}

/** Runs `fn` and counts its wall time towards `metric`, even when it throws. */
export async function timed<T>(metric: Metric, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    addTiming(metric, since(start));
  }
}

/** A fetch whose time counts as `metric`; hand it to an adapter's `fetch` option. */
export const timedFetch = (metric: Metric, f: typeof fetch = fetch): typeof fetch =>
  (input, init) => timed(metric, () => f(input, init));

/** The header value, e.g. `db;dur=12.3, embed;dur=0, total;dur=40.1`. */
export function serverTiming(t: Timings, total: number): string {
  const dur = (n: number) => Math.round(n * 10) / 10;
  return `db;dur=${dur(t.db)}, embed;dur=${dur(t.embed)}, total;dur=${dur(total)}`;
}

/** Counts every Mongo command's round trip as `db` time for the request that sent it (needs `monitorCommands`). */
export function monitorDb(client: MongoClient | undefined): void {
  if (typeof client?.on !== "function") return; // a test double without a client
  const started = new Map<number, { t: Timings | undefined; at: number }>();
  client.on("commandStarted", (e) => started.set(e.requestId, { t: store.getStore(), at: performance.now() }));
  const done = (e: { requestId: number }) => {
    const s = started.get(e.requestId);
    started.delete(e.requestId);
    if (s?.t) s.t.db += since(s.at);
  };
  client.on("commandSucceeded", done);
  client.on("commandFailed", done);
}

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/** Wraps a handler so every response carries Server-Timing (not the SSE stream, which never ends). */
export function withServerTiming(handler: Handler): Handler {
  return (req, res) => {
    const t: Timings = { db: 0, embed: 0 };
    const start = performance.now();
    const writeHead = res.writeHead;
    res.writeHead = function (this: ServerResponse, ...args: Parameters<typeof writeHead>) {
      if (!res.headersSent) res.setHeader("server-timing", serverTiming(t, since(start)));
      return writeHead.apply(this, args);
    } as typeof writeHead;
    return store.run(t, () => handler(req, res));
  };
}
