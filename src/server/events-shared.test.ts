import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ChangeStream, ChangeStreamDocument, ChangeStreamOptions, Document } from "mongodb";
import { encodeToken, serveEvents, type EventsDeps } from "../../api/events.ts";
import { sharedStream } from "../../api/_lib/shared-stream.ts";
import { COOKIE, sign } from "../auth/session.ts";

/** A change stream that yields `queued` and whatever `emit` adds; tryNext drains without waiting. */
function fakeStream(queued: ChangeStreamDocument[] = []) {
  let wake = () => {};
  const s = {
    closed: false,
    resumeToken: { _data: "now-token" },
    emit: (ev: ChangeStreamDocument) => (queued.push(ev), wake()),
    tryNext: async () => queued.shift() ?? null,
    close: async () => { s.closed = true; wake(); },
    async *[Symbol.asyncIterator]() {
      while (!s.closed) {
        const ev = queued.shift();
        if (ev) yield ev;
        else await new Promise<void>((r) => (wake = r));
      }
    },
  };
  return s;
}

const change = (n: number, workspaceId?: string) => ({ _id: { _data: `c${n}` }, operationType: "insert", ns: { db: "mend", coll: "incidents" },
  documentKey: { _id: `doc-${n}` }, fullDocument: { _id: `doc-${n}`, ...(workspaceId ? { workspaceId } : {}) } }) as unknown as ChangeStreamDocument;
const sent = (body: string, n: number) => body.split(`id: ${encodeToken({ _data: `c${n}` })}\nevent: atlas\n`).length - 1;

/** A server on the shared path; `watches` records every watch(): the hub's first, then any catch-ups. */
async function sharedServer(t: { after(fn: () => void): void }, catchUp: ChangeStreamDocument[] = []) {
  const hub = fakeStream();
  const watches: { pipeline: Document[]; options: ChangeStreamOptions }[] = [];
  const watch: EventsDeps["watch"] = async (pipeline, options) => {
    watches.push({ pipeline, options });
    return (watches.length === 1 ? hub : fakeStream(catchUp)) as unknown as ChangeStream;
  };
  const shared = sharedStream(() => watch([], { fullDocument: "updateLookup" }));
  const server = createServer((req, res) => void serveEvents(req, res, { token: "t0ken", heartbeatMs: 10_000, lifetimeMs: 150, watch, shared }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return { hub, watches, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/events` };
}

const auth = { authorization: "Bearer t0ken" };

test("#780: ten clients share one watch(), each gets every change, and the last one out closes it", async (t) => {
  const { hub, watches, url } = await sharedServer(t);
  const responses = await Promise.all(Array.from({ length: 10 }, () => fetch(url, { headers: auth })));
  hub.emit(change(1));
  const bodies = await Promise.all(responses.map((r) => r.text()));
  assert.equal(watches.length, 1, "one change stream for ten viewers");
  for (const body of bodies) {
    assert.match(body, new RegExp(`^retry: 1000\\nid: ${encodeToken(hub.resumeToken)}\\nevent: ready\\n`));
    assert.equal(sent(body, 1), 1);
  }
  assert.ok(hub.closed, "no viewers left, so the shared stream is closed");
});

test("#780: each client only sees its own workspace (#291)", async (t) => {
  process.env.MEND_SESSION_SECRET = "s".repeat(32);
  t.after(() => delete process.env.MEND_SESSION_SECRET);
  const cookie = (ws: string) => ({ cookie: `${COOKIE}=${sign({ uid: "u", login: "u", ws, exp: 2e9 }, "s".repeat(32), "session")}` });
  const { hub, url } = await sharedServer(t);
  const [a, b] = await Promise.all([fetch(url, { headers: cookie("ws-a") }), fetch(url, { headers: cookie("ws-b") })]);
  hub.emit(change(1, "ws-a"));
  hub.emit(change(2, "ws-b"));
  const [bodyA, bodyB] = await Promise.all([a.text(), b.text()]);
  assert.deepEqual([sent(bodyA, 1), sent(bodyA, 2)], [1, 0]);
  assert.deepEqual([sent(bodyB, 1), sent(bodyB, 2)], [0, 1]);
});

test("#780: an old Last-Event-ID catches up on its own stream, then joins the shared one without repeats", async (t) => {
  const { hub, watches, url } = await sharedServer(t, [change(1), change(2)]);
  const last = { _data: "c0" };
  const res = await fetch(url, { headers: { ...auth, "last-event-id": encodeToken(last) } });
  hub.emit(change(2)); // seen by both streams: sent once
  hub.emit(change(3));
  const body = await res.text();
  assert.deepEqual(watches[1]!.options, { fullDocument: "updateLookup", resumeAfter: last });
  assert.deepEqual([1, 2, 3].map((n) => sent(body, n)), [1, 1, 1]);
  assert.ok(body.indexOf(encodeToken({ _data: "c1" })) < body.indexOf(encodeToken({ _data: "c3" })), "missed changes first");
});
