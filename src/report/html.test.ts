import { test } from "node:test";
import assert from "node:assert/strict";
import type { Report } from "./report.ts";
import { esc, renderReportHtml } from "./html.ts";

const report = (over: Partial<Report> = {}): Report => ({
  client: "Acme Gym",
  from: new Date(Date.UTC(2026, 11, 1)),
  to: new Date(Date.UTC(2026, 11, 14)),
  workflowsWatched: 3,
  runsWatched: 50,
  breaksCaughtBefore: 2,
  breaksAfter: 0,
  fixesProven: [{ workflow: "Send invoice", client: "Acme Gym", summary: "Read the subscription from invoice.parent", replayed: 50, passed: 50, approvedBy: "Persia", approvedAt: new Date(Date.UTC(2026, 11, 12)) }],
  silentBreaksCaught: 1,
  badRecordsAfterFix: 0,
  ...over,
});

test("renders the headline figures and the proven fix", () => {
  const html = renderReportHtml(report());
  assert.match(html, /<b>50<\/b><span>runs watched/);
  assert.match(html, /class="stat zero"><b>0<\/b>/);
  assert.match(html, /Replayed on 50 real runs, 50 passed\. Approved by Persia on 12 Dec 2026/);
  assert.match(html, /1 Dec 2026 to 14 Dec 2026/);
  assert.match(html, /width=device-width/);
  assert.doesNotMatch(html, /Caught late/);
});

test("escapes every piece of text from the database", () => {
  const evil = `<script>alert("x")</script>`;
  const html = renderReportHtml(report({ client: evil, fixesProven: [{ ...report().fixesProven[0]!, workflow: evil, summary: "a & b", approvedBy: "O'Brien" }] }), evil);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)/);
  assert.match(html, /a &amp; b/);
  assert.match(html, /O&#39;Brien/);
  assert.equal(esc(undefined), "");
});

test("flags bad records and late catches honestly", () => {
  const html = renderReportHtml(report({ badRecordsAfterFix: 2, breaksAfter: 1, fixesProven: [], client: undefined }));
  assert.match(html, /class="stat bad"><b>2<\/b>/);
  assert.match(html, /Caught late/);
  assert.match(html, /No fixes were needed/);
  assert.match(html, /all clients/);
});
