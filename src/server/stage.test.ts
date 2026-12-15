import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Db } from "mongodb";
import { intervalSec, patchPublished, readStatus, stageTimings } from "./stage.ts";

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

test("stageTimings is {} until a stage run has an approved fix (#798 contract)", async () => {
  assert.deepEqual(await stageTimings({} as Db), {});
});
