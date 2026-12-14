/**
 * The scan's stage events as Server-Sent Events (#357). Stateless per #88: the stream
 * re-reads the scan document from Atlas and sends each stage it hasn't sent yet, so any
 * instance can serve it and a reconnect with `Last-Event-ID` resumes without repeats.
 */
import type { ServerResponse } from "node:http";
import type { Scan } from "./types.ts";

export interface StreamOpts {
  /** The last stage index the client saw (`Last-Event-ID`); -1 for none. */
  after?: number;
  intervalMs?: number;
  /** Closes the stream after this long; the browser's EventSource reconnects on its own. */
  maxMs?: number;
  heartbeatMs?: number;
  wait?: (ms: number) => Promise<void>;
}

/** The SSE frame for stage `i`; the last frame (done or error) carries the whole result. */
export function frameFor(scan: Scan, i: number): string {
  const s = scan.stages[i]!;
  const last = i === scan.stages.length - 1 && (scan.status === "done" || scan.status === "error");
  const data = { scanId: scan._id, stage: s.stage, message: s.message, at: s.at, counts: scan.counts, ...(last ? { status: scan.status, atRisk: scan.atRisk, error: scan.error, ms: scan.ms } : {}) };
  return `id: ${i}\nevent: ${s.stage}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Streams `load()`'s stages until the scan finishes, the client leaves, or `maxMs` passes. */
export async function streamScan(res: ServerResponse, load: () => Promise<Scan | null>, opts: StreamOpts = {}): Promise<void> {
  const { intervalMs = 200, maxMs = 25_000, heartbeatMs = 10_000 } = opts;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let closed = false;
  res.on("close", () => (closed = true));
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
  res.write("retry: 1000\n\n");
  let sent = opts.after ?? -1;
  let lastWrite = 0;
  for (let waited = 0; !closed && waited <= maxMs; waited += intervalMs) {
    const scan = await load();
    if (!scan) {
      res.write(`event: gone\ndata: {}\n\n`);
      break;
    }
    for (let i = sent + 1; i < scan.stages.length; i++, lastWrite = waited) res.write(frameFor(scan, i));
    sent = Math.max(sent, scan.stages.length - 1);
    if (scan.status === "done" || scan.status === "error") break;
    if (waited - lastWrite >= heartbeatMs) (res.write(": keep-alive\n\n"), (lastWrite = waited));
    await wait(intervalMs);
  }
  res.end();
}

/** `Last-Event-ID` as a stage index, or -1. */
export function lastEventId(header: string | string[] | undefined): number {
  const n = Number(Array.isArray(header) ? header[0] : header);
  return Number.isInteger(n) && n >= 0 ? n : -1;
}
