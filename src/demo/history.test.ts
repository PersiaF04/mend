import { test } from "node:test";
import assert from "node:assert/strict";
import { collections, connect, ensureIndexes } from "../core/db.ts";
import { DEMO_WORKFLOW_ID } from "../core/fixtures.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { runOk, watchSummary } from "../product/watch.ts";
import { demoRuns, postedText, refreshDemoRuns } from "./history.ts";

const NOW = new Date("2026-12-15T19:04:30Z");

test("the demo's runs end minutes before now, each with the message its automation posted (#723)", () => {
  const runs = demoRuns(NOW);
  const ages = runs.map((r) => NOW.getTime() - r.startedAt.getTime());
  assert.ok(Math.min(...ages) >= 60_000 && Math.min(...ages) <= 300_000);
  const today = runs.filter((r) => r.startedAt >= new Date("2026-12-15T00:00:00Z")).length;
  assert.ok(today >= 14 && today <= 40, `${today} runs today`);
  for (const r of runs) {
    assert.equal(r.seeded, true);
    assert.equal(r.workspaceId, DEMO_WORKSPACE_ID);
    if (!runOk(r)) continue; // the past breaks Mend mended (#859), checked below
    assert.match(r.outputText!, /^[^·]+ · \$\d{1,3}(,\d{3})*\.\d{2}$|: in_old_\d{4} · \$/);
    assert.doesNotMatch(r.outputText!, /undefined|null|NaN/);
  }
  assert.deepEqual(demoRuns(new Date(NOW.getTime() + 60_000)).map((r) => r._id), runs.map((r) => r._id));
});

test("each RunThread is mostly held; some tear then stitch; newest runs at varied ages; none ends torn (#859)", () => {
  const runs = demoRuns(NOW);
  const week = NOW.getTime() - 7 * 86_400_000;
  const threads = new Map<string, typeof runs>();
  for (const r of [...runs].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())) {
    if (r.startedAt.getTime() >= week) threads.set(r.workflowId, [...(threads.get(r.workflowId) ?? []), r].slice(-14));
  }
  const stitched = [...threads.values()].filter((t) => t.some((r, i) => i > 0 && runOk(r) && !runOk(t[i - 1]!)));
  assert.ok(stitched.length >= 2, `${stitched.length} stitched threads`);
  const all = [...threads.values()].flat();
  assert.ok(all.filter((r) => runOk(r)).length / all.length > 0.9, "mostly held");
  for (const t of threads.values()) {
    assert.equal(t.length, 14);
    assert.ok(runOk(t.at(-1)!), `${t[0]!.workflowId} ends clean`);
  }
  for (const r of all.filter((x) => !runOk(x))) assert.match(r.outputText!, new RegExp(`^.+${r.client}.+(undefined|null|NaN)`));
  const ages = new Set([...threads.values()].map((t) => Math.round((NOW.getTime() - t.at(-1)!.startedAt.getTime()) / 600_000)));
  assert.ok(ages.size >= 5, `newest-run ages ${[...ages]}`);
});

test("posted text follows the mapped fields: renewals vs one-off sales", () => {
  const run = (subscriptionId: string | null) => ({ client: "Acme Gym", steps: [{ node: "Map fields", input: null, output: { invoiceId: "in_1", subscriptionId, amount: 120000 } }] });
  assert.equal(postedText("Renewal reminder", run("sub_1")), "Renewal due: Acme Gym · $1,200.00");
  assert.equal(postedText("Send invoice", run(null)), "One-off sale recorded: Acme Gym · $1,200.00");
});

const uri = process.env.MONGODB_TEST_URI;
test("refresh: one rewrite, then a no-op while fresh; live runs and other workspaces untouched", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_demo_history_${Date.now()}`);
  try {
    await ensureIndexes(db);
    const c = collections(db);
    const stale = demoRuns(new Date("2026-12-14T09:00:00Z")).map(({ outputText: _, seeded: __, ...r }) => r);
    const live = { _id: "n8n-exec-9001", workspaceId: DEMO_WORKSPACE_ID, workflowId: DEMO_WORKFLOW_ID, client: "Acme Gym", platform: "n8n" as const, startedAt: new Date("2026-12-15T19:03:00Z"), status: "success" as const, steps: [{ node: "Report", input: null, output: [{ text: "Renewal due: undefined · $1,200.00" }] }] };
    const other = { ...stale[0]!, workspaceId: "ws-other" };
    await c.runs.insertMany([...stale, live, other]);

    assert.deepEqual(await refreshDemoRuns(db, NOW), { refreshed: true, runs: stale.length });
    assert.deepEqual(await refreshDemoRuns(db, new Date(NOW.getTime() + 60_000)), { refreshed: false, runs: 0 });
    assert.equal(await c.runs.countDocuments({ workspaceId: DEMO_WORKSPACE_ID }), stale.length + 1);
    assert.equal(await c.runs.countDocuments({ workspaceId: "ws-other" }), 1);

    const s = await watchSummary(db, DEMO_WORKSPACE_ID, NOW);
    assert.ok(s.runsCheckedToday >= 15, `${s.runsCheckedToday} today`);
    assert.equal(s.lastCheckedAt, live.startedAt.toISOString());
    assert.deepEqual(s.recent.map((r) => r.seeded), [false, true, true, true, true]);
    assert.ok(s.recent.every((r) => typeof r.outputText === "string"));
    assert.deepEqual(s.recent.filter((r) => !r.ok).map((r) => r.runId), [live._id]);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
