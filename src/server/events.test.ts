import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { ChangeStream, ChangeStreamDocument, ChangeStreamOptions } from "mongodb";
import { encodeToken, serveEvents } from "../../api/events.ts";

/** A change stream with nothing pending: it yields `queued`, then waits until closed. */
function fakeStream(queued: ChangeStreamDocument[] = []) {
  let wake = () => {};
  const s = {
    closed: false,
    resumeToken: { _data: "now-token" },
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

async function serve(t: { after(fn: () => void): void }, handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>) {
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/events`;
}

const auth = { authorization: "Bearer t0ken" };

test("#88: Last-Event-ID resumes the change stream after that token; the ready frame carries the stream's token", async (t) => {
  const opened: ChangeStreamOptions[] = [];
  const stream = fakeStream();
  const url = await serve(t, (req, res) => serveEvents(req, res, {
    token: "t0ken", lifetimeMs: 50, heartbeatMs: 10_000,
    watch: async (_p, o) => (opened.push(o), stream as unknown as ChangeStream),
  }));
  const last = { _data: "8263aa01" };
  const body = await (await fetch(url, { headers: { ...auth, "last-event-id": encodeToken(last) } })).text();
  assert.deepEqual(opened[0], { fullDocument: "updateLookup", resumeAfter: last });
  assert.match(body, new RegExp(`^retry: 1000\\nid: ${encodeToken(stream.resumeToken)}\\nevent: ready\\n`));
  await fetch(url, { headers: { ...auth, "last-event-id": "not a token" } }).then((r) => r.text());
  assert.deepEqual(opened[1], { fullDocument: "updateLookup" }, "a garbled id starts fresh instead of failing");
});

test("#88: a heartbeat comment keeps the connection open, and the stream closes cleanly at the lifetime", async (t) => {
  const stream = fakeStream([{ _id: { _data: "c1" }, operationType: "insert", ns: { db: "mend", coll: "impacts" }, documentKey: { _id: "imp-1" },
    fullDocument: { _id: "imp-1", changeId: "chg-1" } } as unknown as ChangeStreamDocument]);
  const url = await serve(t, (req, res) => serveEvents(req, res, { token: "t0ken", heartbeatMs: 15, lifetimeMs: 120, watch: async () => stream as unknown as ChangeStream }));
  const started = Date.now();
  const res = await fetch(url, { headers: auth });
  assert.equal(res.headers.get("content-type"), "text/event-stream");
  const body = await res.text(); // resolves only once the handler ends the response
  assert.ok(Date.now() - started >= 100, "open until the lifetime");
  assert.ok(stream.closed, "the change stream is closed, not leaked");
  assert.ok(body.split(": heartbeat\n\n").length - 1 >= 3, "a heartbeat every interval");
  assert.match(body, new RegExp(`id: ${encodeToken({ _data: "c1" })}\\nevent: atlas\\n`), "each change's id is its resume token");
});

test("#88: no session and no token is 401, and no stream is opened", async (t) => {
  let opened = 0;
  const url = await serve(t, (req, res) => serveEvents(req, res, { token: "t0ken", watch: async () => (opened++, fakeStream() as unknown as ChangeStream) }));
  assert.equal((await fetch(url)).status, 401);
  assert.equal(opened, 0);
});
