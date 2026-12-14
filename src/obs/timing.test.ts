import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { MongoClient } from "mongodb";
import { addTiming, monitorDb, serverTiming, timed, timedFetch, withServerTiming } from "./timing.ts";

async function serve(handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>) {
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, r));
  const { port } = server.address() as { port: number };
  try {
    return await fetch(`http://127.0.0.1:${port}/api/x`);
  } finally {
    server.close();
  }
}

const parse = (h: string | null) =>
  Object.fromEntries((h ?? "").split(", ").map((p) => [p.split(";")[0], Number(p.split("dur=")[1])]));

test("serverTiming rounds to a tenth of a millisecond", () => {
  assert.equal(serverTiming({ db: 1.234, embed: 0 }, 40.06), "db;dur=1.2, embed;dur=0, total;dur=40.1");
});

test("every response carries db, embed and total", async () => {
  const res = await serve(
    withServerTiming(async (_req, res) => {
      await timed("db", () => new Promise((r) => setTimeout(r, 15)));
      addTiming("embed", 7);
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    }),
  );
  const t = parse(res.headers.get("server-timing"));
  assert.ok(t.db! >= 14, `db ${t.db}`);
  assert.equal(t.embed, 7);
  assert.ok(t.total! >= t.db!, `total ${t.total}`);
});

test("errors still count, and timings outside a request are ignored", async () => {
  addTiming("db", 5); // no request: a no-op, not a throw
  const res = await serve(
    withServerTiming(async (_req, res) => {
      await timed("embed", async () => { throw new Error("voyage down"); }).catch(() => {});
      res.statusCode = 503;
      res.end("down");
    }),
  );
  assert.equal(res.status, 503);
  assert.match(res.headers.get("server-timing") ?? "", /^db;dur=0, embed;dur=[\d.]+, total;dur=[\d.]+$/);
});

test("timedFetch counts the call as embed time", async () => {
  const slow = (async () => (await new Promise((r) => setTimeout(r, 10)), new Response("ok"))) as typeof fetch;
  const res = await serve(
    withServerTiming(async (_req, res) => {
      await timedFetch("embed", slow)("http://voyage.test");
      res.end();
    }),
  );
  assert.ok(parse(res.headers.get("server-timing")).embed! >= 9);
});

test("monitorDb charges each Mongo command to the request that sent it", async () => {
  const client = new EventEmitter();
  monitorDb(client as unknown as MongoClient);
  const res = await serve(
    withServerTiming(async (_req, res) => {
      client.emit("commandStarted", { requestId: 1 });
      await new Promise((r) => setTimeout(r, 12));
      client.emit("commandSucceeded", { requestId: 1 });
      client.emit("commandStarted", { requestId: 2 });
      client.emit("commandFailed", { requestId: 2 });
      res.end();
    }),
  );
  client.emit("commandSucceeded", { requestId: 99 }); // unknown id: ignored
  assert.ok(parse(res.headers.get("server-timing")).db! >= 11);
});

test("monitorDb ignores a db double with no client", () => {
  assert.doesNotThrow(() => monitorDb(undefined));
});
