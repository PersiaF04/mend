/**
 * Smoke test of the Vercel build output (`npx vercel build`) against Atlas Local.
 * Serves the built functions the way vercel.json routes them, then checks health,
 * version, shipping a change, and that /api/events resumes from Last-Event-ID with
 * no frame missed or repeated (#88). Usage: MONGODB_URI=... node scripts/deploy-smoke.ts
 */
import assert from "node:assert/strict";
import { copyFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoClient } from "mongodb";
import { BASIL, WORKFLOWS } from "../src/impact/fixture.ts";

const token = (process.env.MEND_TRIGGER_TOKEN ??= "smoke-token");
process.env.MEND_SSE_LIFETIME_MS ??= "20000";
process.env.MEND_SESSION_SECRET ??= "smoke-session-secret-at-least-32-chars";
type Fn = (req: IncomingMessage, res: ServerResponse) => Promise<void>;
const out = new URL("../.vercel/output/functions/api/", import.meta.url);
copyFileSync(new URL("../VERSION", import.meta.url), new URL("[...path].func/VERSION", out)); // includeFiles
const load = async (name: string): Promise<Fn> => (await import(new URL(`${name}.func/api/${name}.js`, out).href)).default;
const [rest, events] = await Promise.all([load("[...path]"), load("events")]);

const uri = process.env.MONGODB_URI ?? "";
// It drops its database: never point it at Atlas.
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(uri)) throw new Error("deploy-smoke runs against a local MongoDB only");
const client = await new MongoClient(uri).connect();
const db = client.db(process.env.MONGODB_DB ?? "mend");
await db.dropDatabase();
await db.collection("workflows").insertMany(WORKFLOWS as never[]);

const server = createServer((req, res) => void (req.url?.startsWith("/api/events") ? events : rest)(req, res));
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

// Reads need a session or the trigger token (#325).
const auth = { authorization: `Bearer ${token}` };
const get = async (path: string): Promise<any> => {
  const res = await fetch(base + path, { headers: auth });
  assert.equal(res.status, 200, `${path} -> ${res.status}`);
  return res.json();
};

interface Frame { id?: string; event?: string; data?: string }
/** Opens /api/events, reads `count` frames that carry data (and pass `keep`), then disconnects. */
async function readFrames(count: number, lastEventId?: string, during?: () => Promise<void>, keep = (_f: Frame) => true): Promise<Frame[]> {
  const ctl = new AbortController();
  const res = await fetch(`${base}/api/events`, { signal: ctl.signal, headers: { ...auth, ...(lastEventId && { "last-event-id": lastEventId }) } });
  assert.equal(res.headers.get("content-type"), "text/event-stream");
  const frames: Frame[] = [];
  const decoder = new TextDecoder();
  let buf = "";
  let started = false;
  for await (const chunk of res.body!) {
    buf += decoder.decode(chunk, { stream: true });
    let end: number;
    while ((end = buf.indexOf("\n\n")) >= 0) {
      const frame: Frame = {};
      for (const line of buf.slice(0, end).split("\n")) {
        const m = /^(id|event|data): (.*)$/.exec(line);
        if (m) frame[m[1] as keyof Frame] = m[2];
      }
      buf = buf.slice(end + 2);
      if (!frame.event || !keep(frame)) continue; // heartbeat, retry, or not counted
      frames.push(frame);
      if (!started && during) (started = true), await during();
      if (frames.length === count) break;
    }
    if (frames.length === count) break;
  }
  ctl.abort(); // disconnect, like a closed tab
  if (frames.length < count) throw new Error(`stream ended after ${frames.length}/${count} frames`);
  return frames;
}
const docId = (f: Frame) => (JSON.parse(f.data!) as { doc: { _id: string } }).doc._id;

try {
  assert.deepEqual(await get("/healthz"), { ok: true });
  assert.equal((await get("/readyz")).ok, true);
  assert.match((await get("/api/version")).version, /^\d+\.\d+\.\d+/);
  assert.equal((await get("/api/workflows")).length, WORKFLOWS.length);

  // The product API and the lanes' services are mounted, not 404/501 (#269).
  const signin = await fetch(`${base}/api/auth/demo`, { method: "POST" });
  assert.equal(signin.status, 200, `demo sign-in -> ${signin.status}`);
  const me = await fetch(`${base}/api/me`, { headers: { cookie: signin.headers.get("set-cookie")!.split(";")[0]! } });
  assert.equal(me.status, 200, `/api/me -> ${me.status}`);
  assert.ok(Array.isArray((await get("/api/approvals")).approvals), "approvals service is wired");

  // 1 frame (the "ready" marker), then disconnect.
  const [ready] = await readFrames(1);
  assert.equal(ready!.event, "ready");
  assert.ok(ready!.id, "ready frame carries a resume token");

  // Ship Basil while nobody is listening: the analysis runs inside the request (the incident after it).
  const shipped = await fetch(`${base}/api/changes`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(BASIL),
  });
  assert.equal(shipped.status, 202);
  const impacts = (await get("/api/impacts")) as unknown[];
  assert.ok(impacts.length > 0, "the change flagged workflows");

  // Reconnect: every impact written while away arrives once, in order.
  // Atlas rail frames (#667) share the stream; count only the ready and flagged frames under test.
  const missed = await readFrames(impacts.length + 1, ready!.id, undefined, (f) => f.event === "ready" || f.event === "flagged");
  const flagged = missed.filter((f) => f.event === "flagged");
  assert.equal(flagged.length, impacts.length, "no frame missed");
  assert.equal(new Set(flagged.map(docId)).size, impacts.length, "no frame repeated");

  // Reconnect from the last frame: only the next write comes through (the incident's own frames aside).
  const last = flagged.at(-1)!.id;
  const extra = { _id: "imp-smoke-extra", changeId: BASIL._id, workflowId: "wf-smoke", client: "Smoke", platform: "n8n", node: "n", fieldPath: "invoice.subscription", severity: "low", detectedAt: new Date() };
  const after = await readFrames(2, last, async () => void (await db.collection("impacts").insertOne(extra as never)), (f) => f.event === "ready" || f.event === "flagged");
  assert.deepEqual(after.filter((f) => f.event === "flagged").map(docId), [extra._id]);
  console.log(`deploy smoke ok: ${impacts.length} impacts streamed, resume from Last-Event-ID exact`);
} finally {
  server.closeAllConnections();
  server.close();
  await client.close();
}
process.exit(0);
