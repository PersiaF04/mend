import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { metricUpdate, minuteOf, record, renderPrometheus, type MetricDoc } from "./metrics.ts";

const at = new Date("2026-12-15T20:15:42.123Z");

test("a sample upserts its own minute bucket with $inc only", () => {
  const u = metricUpdate({ kind: "histogram", name: "mend_http_request_duration_ms", labels: { route: "/api/x" }, ms: 42 }, at);
  assert.equal(u.filter._id, "mend_http_request_duration_ms|route=/api/x|2026-12-15T20:15:00.000Z");
  assert.deepEqual(u.update.$setOnInsert.minute, minuteOf(at));
  assert.equal(u.update.$inc.count, 1);
  assert.equal(u.update.$inc.sum, 42);
  assert.equal(u.update.$inc["buckets.le_25"], undefined);
  assert.equal(u.update.$inc["buckets.le_50"], 1);
  assert.equal(u.update.$inc["buckets.le_60000"], 1);
  assert.equal(metricUpdate({ kind: "counter", name: "c", labels: {}, inc: 3 }, at).update.$inc.count, 3);
});

test("label order never splits a series", () => {
  const a = metricUpdate({ kind: "counter", name: "c", labels: { a: "1", b: "2" } }, at);
  const b = metricUpdate({ kind: "counter", name: "c", labels: { b: "2", a: "1" } }, at);
  assert.equal(a.filter._id, b.filter._id);
});

test("renders minute buckets summed into Prometheus text", () => {
  const minute = minuteOf(at);
  const docs: MetricDoc[] = [
    { _id: "1", kind: "counter", name: "mend_http_requests_total", labels: { status: "200" }, minute, count: 2 },
    { _id: "2", kind: "counter", name: "mend_http_requests_total", labels: { status: "200" }, minute, count: 3 },
    { _id: "3", kind: "histogram", name: "mend_dur_ms", labels: { route: 'a"b' }, minute, count: 2, sum: 30, buckets: { le_25: 1, le_50: 2 } },
  ];
  const text = renderPrometheus(docs);
  assert.match(text, /^# TYPE mend_dur_ms histogram$/m);
  assert.match(text, /^mend_dur_ms_bucket\{le="10",route="a\\"b"\} 0$/m);
  assert.match(text, /^mend_dur_ms_bucket\{le="25",route="a\\"b"\} 1$/m);
  assert.match(text, /^mend_dur_ms_bucket\{le="\+Inf",route="a\\"b"\} 2$/m);
  assert.match(text, /^mend_dur_ms_sum\{route="a\\"b"\} 30$/m);
  assert.match(text, /^# TYPE mend_http_requests_total counter\nmend_http_requests_total\{status="200"\} 5$/m);
  assert.equal(renderPrometheus([]), "\n");
});

test("record batches upserts and swallows a database error", async () => {
  const calls: unknown[] = [];
  const db = {
    collection: () => ({
      createIndex: async () => "minute_1",
      bulkWrite: async (ops: unknown[]) => void calls.push(ops),
    }),
  } as unknown as Db;
  await record(db, [{ kind: "counter", name: "c", labels: {} }, { kind: "histogram", name: "h", labels: {}, ms: 1 }], at);
  assert.equal((calls[0] as unknown[]).length, 2);
  const broken = { collection: () => { throw new Error("atlas down"); } } as unknown as Db;
  await assert.doesNotReject(record(broken, [{ kind: "counter", name: "c", labels: {} }]));
});
