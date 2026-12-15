import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChangeStream, ChangeStreamDocument } from "mongodb";
import { sharedStream } from "../../api/_lib/shared-stream.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { inWorkspace } from "./scope.ts";

/** A change stream that yields what `emit` hands it, then waits until closed. */
function liveStream() {
  const queue: ChangeStreamDocument[] = [];
  let wake = () => {};
  const s = {
    closed: false,
    resumeToken: { _data: "now-token" },
    emit: (ev: ChangeStreamDocument) => (queue.push(ev), wake()),
    tryNext: async () => null,
    close: async () => { s.closed = true; wake(); },
    async *[Symbol.asyncIterator]() {
      while (!s.closed) {
        const ev = queue.shift();
        if (ev) yield ev;
        else await new Promise<void>((r) => (wake = r));
      }
    },
  };
  return s;
}

const change = (n: number) => ({ _id: { _data: `c${n}` }, operationType: "insert", ns: { db: "mend", coll: "impacts" }, documentKey: { _id: n }, fullDocument: { _id: n } }) as unknown as ChangeStreamDocument;
const take = async (it: AsyncIterable<ChangeStreamDocument>, n: number) => {
  const got: unknown[] = [];
  for await (const ev of it) if (got.push(ev._id) === n) break;
  return got;
};

test("#780: ten subscribers share one watch(), and each gets every change", async () => {
  const streams: ReturnType<typeof liveStream>[] = [];
  const hub = sharedStream(async () => (streams.push(liveStream()), streams.at(-1) as unknown as ChangeStream));
  const subs = await Promise.all(Array.from({ length: 10 }, () => hub.subscribe()));
  assert.equal(streams.length, 1, "one change stream for the instance");
  assert.deepEqual(subs[0]!.token, { _data: "now-token" });
  streams[0]!.emit(change(1));
  streams[0]!.emit(change(2));
  for (const s of subs) assert.deepEqual(await take(s, 2), [{ _data: "c1" }, { _data: "c2" }]);
  for (const s of subs) s.close();
});

test("#780: the last subscriber leaving closes the stream; the next one opens a fresh one", async () => {
  const streams: ReturnType<typeof liveStream>[] = [];
  const hub = sharedStream(async () => (streams.push(liveStream()), streams.at(-1) as unknown as ChangeStream));
  const [a, b] = await Promise.all([hub.subscribe(), hub.subscribe()]);
  a!.close();
  assert.equal(streams[0]!.closed, false, "still one viewer");
  b!.close();
  await new Promise((r) => setImmediate(r));
  assert.equal(streams[0]!.closed, true, "no viewers, no stream");
  const c = await hub.subscribe();
  assert.equal(streams.length, 2);
  c.close();
});

test("#780: a failed open ends every waiting subscriber, and the next subscribe retries", async () => {
  let opens = 0;
  const hub = sharedStream(async () => {
    if (opens++ === 0) throw new Error("atlas down");
    return liveStream() as unknown as ChangeStream;
  });
  await assert.rejects(hub.subscribe(), /atlas down/);
  (await hub.subscribe()).close();
  assert.equal(opens, 2);
});

test("#780: the in-memory workspace filter matches workspaceScope (#291)", () => {
  assert.equal(inWorkspace(undefined, { workspaceId: "ws-a" }), true, "the trigger token sees everything");
  assert.equal(inWorkspace("ws-a", { workspaceId: "ws-a" }), true);
  assert.equal(inWorkspace("ws-a", { workspaceId: "ws-b" }), false);
  assert.equal(inWorkspace("ws-a", {}), false, "unstamped documents belong to the demo only");
  assert.equal(inWorkspace(DEMO_WORKSPACE_ID, {}), true);
  assert.equal(inWorkspace(DEMO_WORKSPACE_ID, null), true, "as $exists: false matches a missing fullDocument");
  assert.equal(inWorkspace(DEMO_WORKSPACE_ID, { workspaceId: "ws-a" }), false);
});
