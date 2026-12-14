import { test } from "node:test";
import assert from "node:assert/strict";
import { workflows } from "../core/fixtures.ts";
import { MonthSummarySchema, type ReliabilityIncident } from "../core/types.ts";
import { generateHistory } from "../history/generate.ts";
import { seedHistory } from "../history/seed.ts";
import { demoClients } from "../product/seed.ts";
import { cookieFor, startProduct, TEST_URI } from "../product/testkit.ts";
import { buildMonthSummary, monthBounds } from "./month.ts";

const NOW = new Date("2026-12-15T12:00:00Z");
const day = (iso: string, runs: number, failed: number) => ({ day: new Date(iso), runs, failed, uptime: 1 - failed / runs, uptime7d: 1 });

test("monthBounds: last full month by default, month to date clipped at today", () => {
  const nov = monthBounds(NOW);
  assert.deepEqual([nov.month, nov.from.toISOString(), nov.to.toISOString(), nov.prevFrom.toISOString()], ["2026-11", "2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z", "2026-10-01T00:00:00.000Z"]);
  assert.equal(monthBounds(NOW, "2026-12").to.toISOString(), "2026-12-15T00:00:00.000Z");
  assert.equal(monthBounds(new Date("2027-01-10T00:00:00Z")).month, "2026-12", "January's default is December");
});

test("the summary counts only fixes proven in the month, and lists what's coming for this client", () => {
  const inc = (id: string, provenAt: string, caught: boolean) => ({
    _id: id, vendor: "stripe", change: "c", workflowId: "wf", workflow: "Refund to Slack", platform: "n8n", detectedAt: new Date(Date.parse(provenAt) - 600_000),
    provenAt: new Date(provenAt), approvedAt: new Date(provenAt), minutesToProvenFix: 10, caughtBeforeCustomers: caught, failedRuns: 0, fixedBy: "Tom Okafor", approvedBy: "Priya Shah",
  }) satisfies ReliabilityIncident;
  const s = buildMonthSummary({
    client: { _id: "cl-acme-gym", name: "Acme Gym" }, bounds: monthBounds(NOW),
    days: [day("2026-11-02", 1000, 2), day("2026-11-03", 1000, 0)], previous: [day("2026-10-02", 1000, 40)],
    incidents: [inc("a", "2026-11-09T10:00:00Z", true), inc("b", "2026-10-09T10:00:00Z", false)],
    upcoming: [{ changeId: "x", vendor: "HubSpot", title: "t", effectiveAt: "2027-02-16", precision: "day", daysLeft: 63, sourceUrl: "https://x.example", affectedWorkflows: 1, clients: [{ client: "Acme Gym", workflows: [{ _id: "w", name: "New member welcome", platform: "make" }] }] }],
  });
  assert.deepEqual([s.runs, s.failed, s.breaksCaughtBeforeCustomers, s.breaksReachedCustomers, s.previousUptime], [2000, 2, 1, 0, 0.96]);
  assert.equal(s.headline, "In November, 2,000 runs went through your automations and 99.9% succeeded. Mend caught 1 of 1 vendor change before it reached you.");
  assert.deepEqual(s.upcoming.map((u) => u.workflows), [["New member welcome"]]);
});

test("GET /api/clients/:id/report: November for Acme Gym from the seeded history", { skip: !TEST_URI && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const p = await startProduct({ now: () => NOW });
  try {
    await p.db.collection("clients").insertMany(demoClients(NOW) as never[]);
    await p.db.collection("workflows").insertMany(workflows().map((w) => ({ ...w, workspaceId: "ws-northlight" })) as never[]);
    await p.db.collection("members").insertOne({ _id: "m-v", workspaceId: "ws-northlight", userId: "github:1", login: "v", role: "viewer", joinedAt: NOW } as never);
    await seedHistory(p.db, "ws-northlight", NOW);
    const cookie = await cookieFor("github:1", "ws-northlight");
    const s = MonthSummarySchema.parse((await p.call("GET", "/api/clients/cl-acme-gym/report", undefined, cookie)).json);
    const nov = generateHistory("ws-northlight", NOW).runDays.filter((d) => d.meta.client === "Acme Gym" && d.day.toISOString().startsWith("2026-11"));
    assert.equal(s.runs, nov.reduce((n, d) => n + d.runs, 0));
    assert.ok(s.fixes.length >= 2 && s.breaksReachedCustomers === 0, "Nov: refund and door-access changes, both caught early");
    assert.ok(s.previousUptime! < s.uptime, "October had the pre-Mend spikes");
    assert.equal((await p.call("GET", "/api/clients/cl-acme-gym/report?month=2027-03", undefined, cookie)).status, 400);
    assert.equal((await p.call("GET", "/api/clients/cl-acme-gym/report?month=nope", undefined, cookie)).status, 400);
  } finally {
    await p.close();
  }
});
