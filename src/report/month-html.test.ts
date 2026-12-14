import { test } from "node:test";
import assert from "node:assert/strict";
import { MonthSummarySchema } from "../core/types.ts";
import { renderMonthHtml } from "./month-html.ts";

const summary = MonthSummarySchema.parse({
  client: { _id: "cl-acme-gym", name: "Acme <Gym>" }, month: "2026-11", from: "2026-11-01", to: "2026-12-01",
  headline: "In November, 2,000 runs went through your automations and 99.9% succeeded.",
  runs: 2000, failed: 2, uptime: 0.999, previousUptime: 0.96, breaksCaughtBeforeCustomers: 1, breaksReachedCustomers: 0,
  fixes: [{
    _id: "i", vendor: "stripe", change: "Charges: amount_refunded moved", workflowId: "wf", workflow: "Refund to Slack", platform: "n8n",
    detectedAt: "2026-11-06T10:00:00Z", provenAt: "2026-11-06T10:12:00Z", approvedAt: "2026-11-06T11:00:00Z", minutesToProvenFix: 12,
    caughtBeforeCustomers: true, failedRuns: 0, fixedBy: "Tom Okafor", approvedBy: "Priya Shah",
  }],
  series: [{ day: "2026-11-01", runs: 1000, failed: 2, uptime: 0.998, uptime7d: 0.998 }, { day: "2026-11-02", runs: 1000, failed: 0, uptime: 1, uptime7d: 0.999 }],
  upcoming: [{ vendor: "HubSpot", title: "v1 OAuth sunset", effectiveAt: "2027-02-16", daysLeft: 63, workflows: ["New member welcome"] }],
});

test("the month page: headline, trend, who signed off, what's coming, escaped", () => {
  const html = renderMonthHtml(summary, "Northlight Automation");
  assert.match(html, /<h1>Acme &lt;Gym&gt;, November 2026<\/h1>/);
  assert.match(html, /99\.9%<\/b><span>succeeded \(96\.0% the month before\)/);
  assert.match(html, /Fix proven in 12 min\. Written by Tom Okafor, approved by Priya Shah on 6 Nov 2026/);
  assert.match(html, /HubSpot<\/strong>, 2027-02-16 \(63 days\)/);
  assert.match(html, /1 Nov 2026 to 30 Nov 2026/);
  assert.equal((html.match(/<rect class="f"/g) ?? []).length, 1, "one day with failures, drawn in red");
  assert.ok(!html.includes("<Gym>"));
});

test("a quiet month says so, and has no Coming up section", () => {
  const html = renderMonthHtml({ ...summary, fixes: [], upcoming: [], previousUptime: null });
  assert.match(html, /No vendor change touched your workflows this month/);
  assert.ok(!html.includes("Coming up") && html.includes("Your automation team"));
});
