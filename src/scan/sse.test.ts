import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import { lastEventId, streamScan } from "./sse.ts";
import type { Scan, ScanStatus } from "./types.ts";

function fakeRes() {
  const out = { status: 0, body: "", ended: false };
  const res = Object.assign(new EventEmitter(), {
    writeHead: (s: number) => ((out.status = s), res),
    write: (chunk: string) => ((out.body += chunk), true),
    end: () => void (out.ended = true),
  });
  return { res: res as unknown as ServerResponse, out };
}

const at = new Date("2026-12-15T20:15:00Z");
const scanAt = (status: ScanStatus, stages: ScanStatus[]): Scan => ({
  _id: "scan-c1", workspaceId: "ws-a", connectionId: "c1", clientId: "cl", platform: "n8n", source: "sample", status,
  counts: { workflows: 3, changes: 1, impacts: 2, atRisk: 1, review: 0 }, startedAt: at, updatedAt: at,
  atRisk: status === "done" ? [{ workflowId: "wf-1", name: "Send invoice", client: "Acme Gym", platform: "n8n", changeId: "change-stripe-basil", changeTitle: "Basil", vendor: "stripe", severity: "medium", fieldPaths: ["invoice.subscription"] }] : [],
  stages: stages.map((stage) => ({ stage, at, message: stage })),
});
const events = (body: string) => [...body.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]);

test("streams each stage once, in order, and ends with the result on done", async () => {
  const states = [scanAt("queued", ["queued"]), scanAt("listing", ["queued", "listing"]), scanAt("done", ["queued", "listing", "analyzing", "done"])];
  let n = 0;
  const { res, out } = fakeRes();
  await streamScan(res, async () => states[Math.min(n++, states.length - 1)]!, { wait: async () => {} });
  assert.equal(out.status, 200);
  assert.deepEqual(events(out.body), ["queued", "listing", "analyzing", "done"]);
  assert.match(out.body, /id: 3\nevent: done\ndata: .*"atRisk":\[\{"workflowId":"wf-1"/);
  assert.ok(out.ended);
});

test("resumes after Last-Event-ID without repeats", async () => {
  const { res, out } = fakeRes();
  await streamScan(res, async () => scanAt("done", ["queued", "listing", "analyzing", "done"]), { after: lastEventId("1"), wait: async () => {} });
  assert.deepEqual(events(out.body), ["analyzing", "done"]);
  assert.equal(lastEventId(undefined), -1);
  assert.equal(lastEventId("abc"), -1);
});

test("closes after maxMs with heartbeats, and says gone for a missing scan", async () => {
  const { res, out } = fakeRes();
  await streamScan(res, async () => scanAt("listing", ["queued", "listing"]), { intervalMs: 100, maxMs: 1000, heartbeatMs: 300, wait: async () => {} });
  assert.deepEqual(events(out.body), ["queued", "listing"]);
  assert.ok((out.body.match(/: keep-alive/g) ?? []).length >= 2);
  assert.ok(out.ended);

  const gone = fakeRes();
  await streamScan(gone.res, async () => null, { wait: async () => {} });
  assert.deepEqual(events(gone.out.body), ["gone"]);
});

test("stops polling when the client disconnects", async () => {
  const { res, out } = fakeRes();
  let loads = 0;
  await streamScan(res, async () => (++loads === 2 && res.emit("close"), scanAt("listing", ["queued"])), { wait: async () => {} });
  assert.equal(loads, 2);
  assert.ok(out.ended);
});
