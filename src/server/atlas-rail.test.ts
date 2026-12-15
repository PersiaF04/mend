import { test } from "node:test";
import assert from "node:assert/strict";
import { Timestamp, type ChangeStreamDocument } from "mongodb";
import { atlasFrame, eventsPipeline, WATCHED } from "../../api/events.ts";

const ev = (coll: string, op: string, extra: Record<string, unknown> = {}) =>
  ({ _id: { _data: "8263" }, operationType: op, ns: { db: "mend", coll }, documentKey: { _id: "chg-1" }, fullDocument: { _id: "chg-1" }, ...extra }) as unknown as ChangeStreamDocument;

test("#667: the rail watches incidents, proofs, fixes and approvals, and never ships fix vectors", () => {
  for (const coll of ["incidents", "proofs", "fixes", "approvals"]) assert.ok(WATCHED.includes(coll), coll);
  const [match, project] = eventsPipeline(undefined);
  assert.deepEqual((match!.$match as Record<string, { $in: string[] }>)["ns.coll"]!.$in, WATCHED);
  assert.deepEqual(project, { $project: { "fullDocument.embedding": 0 } });
});

test("#667: a change becomes {type: atlas, coll, op, id, at}, timed by Atlas", () => {
  const wallTime = new Date("2026-12-15T14:02:11.000Z");
  assert.deepEqual(atlasFrame(ev("incidents", "insert", { wallTime })), {
    type: "atlas", coll: "incidents", op: "insert", id: "chg-1", at: "2026-12-15T14:02:11.000Z",
  });
  // Before 6.0 there is no wallTime: the cluster time's seconds stand in.
  const clusterTime = new Timestamp({ t: Math.floor(wallTime.getTime() / 1000), i: 1 });
  assert.equal(atlasFrame(ev("proofs", "update", { clusterTime }))?.at, "2026-12-15T14:02:11.000Z");
  assert.equal(atlasFrame({ operationType: "invalidate", _id: {} } as unknown as ChangeStreamDocument), undefined);
});
