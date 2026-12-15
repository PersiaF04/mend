/**
 * GET /api/events: live stage updates as Server-Sent Events, straight from an Atlas
 * change stream opened for this connection (#88). Each frame's id is the change's
 * resume token, so EventSource's Last-Event-ID resumes with nothing missed or repeated.
 * Stage names come from lane 8's STAGE_BY_COLLECTION, so frames match the local EventHub.
 * Every write the stream sees is also an `atlas` frame (#667), the rail that shows Atlas at work.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ChangeStream, ChangeStreamDocument, ChangeStreamOptions, Document, ResumeToken } from "mongodb";
import { caller } from "../src/server/caller.ts";
import { inWorkspace, workspaceScope } from "../src/server/scope.ts";
import { COLLECTIONS } from "../src/core/db.ts";
import { STAGE_BY_COLLECTION, stageOf } from "../src/server/streams.ts";
import { db } from "./_lib/mongo.ts";
import { sharedStream, type SharedStream } from "./_lib/shared-stream.ts";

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

/** The stage collections and stage moments (#706), plus incidents and fixes for the Atlas rail (#667). */
export const WATCHED = [...new Set([...Object.keys(STAGE_BY_COLLECTION), COLLECTIONS.stageEvents, COLLECTIONS.incidents, COLLECTIONS.fixes])];

/** Watched writes of the caller's workspace (#291); the trigger token sees them all. Fix vectors stay in Atlas. */
export const eventsPipeline = (ws: string | undefined) => [
  { $match: { "ns.coll": { $in: WATCHED }, operationType: { $in: ["insert", "update", "replace"] }, ...workspaceScope(ws, "fullDocument.") } },
  { $project: { "fullDocument.embedding": 0 } },
];

export interface AtlasFrame { type: "atlas"; coll: string; op: string; id: string; at: string }

/** One rail tick: which collection, which operation, which document, and when Atlas wrote it. */
export function atlasFrame(ev: ChangeStreamDocument): AtlasFrame | undefined {
  if (!("ns" in ev) || !("documentKey" in ev)) return undefined;
  const wall = "wallTime" in ev && ev.wallTime instanceof Date ? ev.wallTime : undefined;
  const at = wall ?? ("clusterTime" in ev && ev.clusterTime ? new Date(ev.clusterTime.getHighBits() * 1000) : new Date());
  return { type: "atlas", coll: ev.ns.coll ?? "", op: ev.operationType, id: String((ev.documentKey as { _id?: unknown })._id), at: at.toISOString() };
}

/** What the handler needs from outside, so the resume, heartbeat and close are testable without Atlas. */
export interface EventsDeps {
  watch(pipeline: Document[], options: ChangeStreamOptions): Promise<ChangeStream>;
  token?: string;
  heartbeatMs?: number;
  lifetimeMs?: number;
  /** MEND_SHARED_STREAM=1 (#780): every client of this instance joins one change stream. */
  shared?: SharedStream;
}

let shared: SharedStream | undefined;

export default function events(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const watch: EventsDeps["watch"] = async (pipeline, options) => (await db()).watch(pipeline, options);
  if (process.env.MEND_SHARED_STREAM === "1") shared ??= sharedStream(() => watch(eventsPipeline(undefined), { fullDocument: "updateLookup" }));
  else shared = undefined;
  return serveEvents(req, res, { watch, token: process.env.MEND_TRIGGER_TOKEN || undefined, shared });
}

function openSse(res: ServerResponse): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
}

/** An `atlas` rail frame for every change, then a stage frame when the change moves the stage. */
function sendChange(res: ServerResponse, ev: ChangeStreamDocument): void {
  if (!("ns" in ev) || !("fullDocument" in ev)) return;
  const id = `id: ${encodeToken(ev._id)}\n`;
  const rail = atlasFrame(ev);
  if (rail) res.write(`${id}event: atlas\ndata: ${JSON.stringify(rail)}\n\n`);
  const collection = ev.ns.coll ?? "";
  const stage = stageOf(collection, ev.fullDocument);
  if (!stage) return;
  const data = JSON.stringify({ stage, collection, doc: ev.fullDocument });
  res.write(`${id}event: ${stage}\ndata: ${data}\n\n`);
}

export async function serveEvents(req: IncomingMessage, res: ServerResponse, deps: EventsDeps): Promise<void> {
  const who = caller(req, deps.token);
  if (!who) {
    res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: "sign in first" }));
    return;
  }
  const resumeAfter = decodeToken(req.headers["last-event-id"]);
  const ws = who.kind === "session" ? who.ws : undefined;
  if (deps.shared) return serveShared(req, res, deps, deps.shared, ws, resumeAfter);
  const stream = await deps.watch(eventsPipeline(ws), { fullDocument: "updateLookup", ...(resumeAfter ? { resumeAfter } : {}) });
  openSse(res);
  const send = (ev: ChangeStreamDocument) => sendChange(res, ev);
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), deps.heartbeatMs ?? HEARTBEAT_MS);
  const stop = () => void stream.close().catch(() => {});
  const lifetime = setTimeout(stop, deps.lifetimeMs ?? LIFETIME_MS);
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

/**
 * #780: join the instance's shared stream, keeping only this workspace's changes. A
 * Last-Event-ID first replays what was missed on its own catch-up stream, then the client
 * reads the shared changes it buffered meanwhile, skipping any the catch-up already sent.
 */
async function serveShared(req: IncomingMessage, res: ServerResponse, deps: EventsDeps, hub: SharedStream, ws: string | undefined, resumeAfter: ResumeToken | undefined): Promise<void> {
  const sub = await hub.subscribe();
  let catchUp: ChangeStream | undefined;
  try {
    if (resumeAfter) catchUp = await deps.watch(eventsPipeline(ws), { fullDocument: "updateLookup", resumeAfter });
  } catch (err) {
    sub.close();
    throw err;
  }
  openSse(res);
  let stopped = false;
  const stop = () => {
    stopped = true;
    sub.close();
    void catchUp?.close().catch(() => {});
  };
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), deps.heartbeatMs ?? HEARTBEAT_MS);
  const lifetime = setTimeout(stop, deps.lifetimeMs ?? LIFETIME_MS);
  req.on("close", stop);
  try {
    res.write(`retry: 1000\n${catchUp ? "" : `id: ${encodeToken(sub.token)}\n`}event: ready\ndata: {}\n\n`);
    const seen = new Set<string>();
    if (catchUp) {
      for (let ev = await catchUp.tryNext(); ev; ev = await catchUp.tryNext()) {
        seen.add(encodeToken(ev._id));
        sendChange(res, ev);
      }
      res.write(`id: ${encodeToken(catchUp.resumeToken)}\n\n`); // caught up to here, even if nothing matched
      void catchUp.close().catch(() => {});
    }
    for await (const ev of sub) {
      if (seen.delete(encodeToken(ev._id))) continue;
      if ("fullDocument" in ev && inWorkspace(ws, ev.fullDocument)) sendChange(res, ev);
    }
  } catch (err) {
    if (!stopped) res.write(`event: error\ndata: ${JSON.stringify({ error: (err as Error).message })}\n\n`);
  } finally {
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    stop();
    res.end();
  }
}
