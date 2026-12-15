import { test } from "node:test";
import assert from "node:assert/strict";
import { workflows } from "../core/fixtures.ts";
import { StatsOverviewSchema } from "../core/types.ts";
import { generateHistory } from "../history/generate.ts";
import { dailySeries, windowDays } from "../history/pipelines.ts";
import { seedHistory } from "../history/seed.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const NOW = new Date("2026-12-15T12:00:00Z");

test("the daily series densifies and rolls a 7-day window", () => {
  const { from, to } = windowDays(NOW, 90);
  assert.equal((to.getTime() - from.getTime()) / 86_400_000, 90);
  const stages = dailySeries("ws", from, to).map((s) => Object.keys(s)[0]);
  assert.ok(stages.indexOf("$densify") < stages.indexOf("$setWindowFields"));
});

test("GET /api/stats/overview: numbers that match the seeded history", { skip: !TEST_URI && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const p = await startProduct({ now: () => NOW });
  try {
    await p.db.collection("workflows").insertMany(workflows().map((w) => ({ ...w, workspaceId: "ws-a" })) as never[]);
    await p.db.collection("members").insertOne({ _id: "m1", workspaceId: "ws-a", userId: "github:1", login: "a", role: "viewer", joinedAt: NOW } as never);
    const cookie = await cookieFor("github:1", "ws-a");
    const empty = StatsOverviewSchema.parse((await p.call("GET", "/api/stats/overview", undefined, cookie)).json);
    assert.equal(empty.series.length, 90, "an empty workspace still gets 90 days, all up");
    assert.equal(empty.meanMinutesToProvenFix, null);

    await seedHistory(p.db, "ws-a", NOW);
    // A day with no runs at all must still appear, as 100% up.
    const gap = new Date("2026-11-20T00:00:00Z");
    await p.db.collection("run_daily").deleteMany({ "meta.workspaceId": "ws-a", day: gap });
    const s = StatsOverviewSchema.parse((await p.call("GET", "/api/stats/overview", undefined, cookie)).json);
    const h = generateHistory("ws-a", NOW);
    const kept = h.runDays.filter((d) => d.day.getTime() !== gap.getTime());
    assert.equal(s.workflowsGuarded, 23);
    assert.equal(s.breaksTotal, h.incidents.length);
    assert.equal(s.breaksCaughtBeforeCustomers, h.incidents.filter((i) => i.caughtBeforeCustomers).length);
    assert.equal(s.runs90d, kept.reduce((n, d) => n + d.runs, 0));
    assert.equal(s.series.length, 90);
    const quiet = s.series.find((x) => x.day.getTime() === gap.getTime())!;
    assert.deepEqual([quiet.runs, quiet.uptime], [0, 1]);
    assert.ok(s.meanMinutesToProvenFix! < 60 && s.hoursSaved > 100, JSON.stringify(s.hoursSavedBasis));
    assert.ok(Math.min(...s.series.map((x) => x.uptime)) < 0.99, "the pre-Mend spikes show in the series");
    assert.equal((await p.call("GET", "/api/stats/overview")).status, 401);
  } finally {
    await p.close();
  }
});
