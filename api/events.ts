/**
 * GET /api/events: live stage updates as Server-Sent Events, straight from an Atlas
 * change stream opened for this connection (#88). Each frame's id is the change's
 * resume token, so EventSource's Last-Event-ID resumes with nothing missed or repeated.
 * Stage names come from lane 8's STAGE_BY_COLLECTION, so frames match the local EventHub.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ChangeStreamDocument, ResumeToken } from "mongodb";
import { caller } from "../src/server/caller.ts";
import { workspaceScope } from "../src/server/scope.ts";
import { STAGE_BY_COLLECTION } from "../src/server/streams.ts";
import { db } from "./_lib/mongo.ts";

const HEARTBEAT_MS = 15_000;
/** Close before the 300 s function limit; the browser reconnects with Last-Event-ID. */
const LIFETIME_MS = Number(process.env.MEND_SSE_LIFETIME_MS ?? 280_000);

export const encodeToken = (t: ResumeToken): string => Buffer.from(JSON.stringify(t)).toString("base64url");
export function decodeToken(id: string | string[] | undefined): ResumeToken | undefined {
  if (typeof id !== "string" || !id) return undefined;
  try {
    return JSON.parse(Buffer.from(id, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Pipeline stages only, of the caller's workspace (#291); the trigger token sees them all. */
export const eventsPipeline = (ws: string | undefined) => [
  { $match: { "ns.coll": { $in: Object.keys(STAGE_BY_COLLECTION) }, operationType: { $in: ["insert", "update", "replace"] }, ...workspaceScope(ws, "fullDocument.") } },
];

export default async function events(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const who = caller(req, process.env.MEND_TRIGGER_TOKEN || undefined);
  if (!who) {
    res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: "sign in first" }));
    return;
  }
  const resumeAfter = decodeToken(req.headers["last-event-id"]);
  const stream = (await db()).watch(
    eventsPipeline(who.kind === "session" ? who.ws : undefined),
    { fullDocument: "updateLookup", ...(resumeAfter ? { resumeAfter } : {}) },
  );
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  const send = (ev: ChangeStreamDocument) => {
    if (!("ns" in ev) || !("fullDocument" in ev)) return;
    const collection = ev.ns.coll ?? "";
    const stage = STAGE_BY_COLLECTION[collection];
    const data = JSON.stringify({ stage, collection, doc: ev.fullDocument });
    res.write(`id: ${encodeToken(ev._id)}\nevent: ${stage}\ndata: ${data}\n\n`);
  };
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), HEARTBEAT_MS);
  const stop = () => void stream.close().catch(() => {});
  const lifetime = setTimeout(stop, LIFETIME_MS);
  req.on("close", stop);
  try {
    // The first round trip opens the stream. With nothing pending, its token marks
    // "now", so a reconnect resumes from here; otherwise the first change's id does.
    const first = await stream.tryNext();
    const id = first ? "" : `id: ${encodeToken(stream.resumeToken)}\n`;
    res.write(`retry: 1000\n${id}event: ready\ndata: {}\n\n`);
    if (first) send(first);
    for await (const ev of stream) send(ev);
  } catch (err) {
    if (!stream.closed) res.write(`event: error\ndata: ${JSON.stringify({ error: (err as Error).message })}\n\n`);
  } finally {
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    stop();
    res.end();
  }
}
