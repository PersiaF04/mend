import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { intervalSec, patchPublished, readStatus, buildStageTimings } from "./stage.ts";

const live = JSON.parse(readFileSync(new URL("../../fixtures/live-demo/renewal-alerts.n8n.json", import.meta.url), "utf8"));

test("the schedule interval comes from the trigger node, with n8n's omitted defaults (#706)", () => {
  assert.equal(intervalSec(live.nodes), 60);
  const rule = (r: Record<string, unknown>) => [{ type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval: [r] } } }];
  assert.equal(intervalSec(rule({ field: "seconds", secondsInterval: 15 })), 15);
  assert.equal(intervalSec(rule({ field: "seconds" })), 30);
  assert.equal(intervalSec(rule({ field: "cronExpression", expression: "* * * * *" })), null);
  assert.equal(intervalSec([{ type: "n8n-nodes-base.interval", parameters: { interval: 2, unit: "minutes" } }]), 120);
  assert.equal(intervalSec([{ type: "n8n-nodes-base.webhook" }]), null);
});

test("patchPublished reads the live nodes: v1 is not patched, the renamed path is", () => {
  assert.equal(patchPublished(live.nodes), false);
  const fixed = JSON.parse(JSON.stringify(live.nodes).replaceAll("$json.customer_name", "$json.customer.display_name"));
  assert.equal(patchPublished(fixed), true);
});

test("readStatus counts down from the last run and caches for 5 s", async () => {
  let calls = 0;
  const n8n = {
    getWorkflow: async () => (calls++, { ...live, id: "wf9", active: true, versionId: "v-1", updatedAt: "2026-12-15T19:00:00.000Z" }),
    lastExecutionAt: async () => "2026-12-15T19:04:03.000Z",
  };
  const t0 = Date.parse("2026-12-15T19:04:10Z");
  const s = await readStatus(n8n, "wf9", t0);
  assert.deepEqual([s.intervalSec, s.lastExecutionAt, s.nextRunAt, s.patchPublished, s.versionId], [60, "2026-12-15T19:04:03.000Z", "2026-12-15T19:05:03.000Z", false, "v-1"]);
  await readStatus(n8n, "wf9", t0 + 4_000);
  assert.equal(calls, 1, "cached");
  await readStatus(n8n, "wf9", t0 + 6_000);
  assert.equal(calls, 2, "refreshed after 5 s");
});

const T = (s: number) => new Date(Date.UTC(2026, 11, 15, 19, 0, s));
const first = { incidentId: "chg-live-1", stages: { ingest: { startedAt: T(2), endedAt: T(3) }, impact: { startedAt: T(1) }, approve: { endedAt: T(40) } }, approval: { by: "Persia", decidedAt: T(38), appliedAt: T(41) } };
const second = { event: { failureId: "f-second-1", matchedFixId: "fix-basil", approvalId: "ap-auto", method: "rankFusion", queryMs: 184 }, failure: { occurredAt: T(50) }, approval: { appliedAt: T(58) } };

test("stageTimings is {} with no approved stage incident (#798)", () => {
  assert.deepEqual(buildStageTimings({}), {});
  assert.deepEqual(buildStageTimings({ first: { ...first, stages: {} } }), {}, "no recorded start: no first, never a guessed one");
});

test("only first: detected at the earliest stage start, verified when the patch went live (#798)", () => {
  assert.deepEqual(buildStageTimings({ first }), {
    first: { incidentId: "chg-live-1", detectedAt: T(1).toISOString(), verifiedAt: T(41).toISOString(), approvedBy: "Persia" },
  });
  const pending = buildStageTimings({ first: { ...first, approval: { by: "Persia", decidedAt: T(38) } } });
  assert.ok(pending.first && !("verifiedAt" in pending.first), "not live yet: no verifiedAt");
});

test("both, from memory; a missing queryMs is omitted, a text-only match is not a memory fix (#798)", () => {
  const both = buildStageTimings({ first, second });
  assert.deepEqual(both.second, {
    incidentId: "f-second-1", detectedAt: T(50).toISOString(), verifiedAt: T(58).toISOString(), fromMemory: true, fixId: "fix-basil", method: "rankFusion", queryMs: 184,
  });
  assert.equal(both.first?.incidentId, "chg-live-1");
  const { queryMs: _q, ...unmeasured } = second.event;
  const noMs = buildStageTimings({ first, second: { ...second, event: unmeasured } });
  assert.ok(noMs.second && !("queryMs" in noMs.second));
  assert.equal(noMs.second.method, "rankFusion");
  assert.equal(buildStageTimings({ second: { ...second, event: { ...second.event, method: "text-only" } } }).second, undefined);
});
