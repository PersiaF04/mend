import test from "node:test";
import assert from "node:assert/strict";
import { DEADLINES, daysUntil, upcoming, deadlinesFrom } from "../../src/vendors/deadlines.ts";

const now = new Date("2026-12-14T19:11:00Z");

test("every deadline is 2027 or later, dated, sourced and unique", () => {
  assert.ok(DEADLINES.length > 0);
  for (const entry of DEADLINES) {
    assert.match(entry.deadline, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.deadline >= "2027-01-01", entry.changeId);
    assert.equal(new URL(entry.source).protocol, "https:");
  }
  assert.equal(new Set(DEADLINES.map((entry) => entry.changeId)).size, DEADLINES.length);
});

test("daysUntil counts whole UTC days", () => {
  assert.equal(daysUntil("2027-01-01", now), 18);
  assert.equal(daysUntil("2026-12-14", now), 0);
  assert.equal(daysUntil("2026-12-10", now), -4);
  assert.throws(() => daysUntil("soon", now), /Invalid deadline/);
});

test("upcoming returns deadlines within the window, soonest first", () => {
  const ids = upcoming(now, 30).map((entry) => entry.changeId);
  assert.deepEqual(ids, ["shopify-admin-2026-01-unsupported", "hubspot-2027-03-endpoint-changes"]);
  assert.deepEqual(upcoming(now, 10), []);
  const past = { vendor: "X", changeId: "past", deadline: "2026-12-01", source: "https://example.com" };
  assert.deepEqual(upcoming(now, 400, [past]), []);
});

test("deadlinesFrom keeps only registered changes effective from 2027", () => {
  const base = { title: "t", announcedAt: "2026-01-01", replacements: [], platforms: ["n8n"] };
  const records = [
    { ...base, id: "late", vendor: "A", effectiveAt: "2027-02-01", changelogUrl: "https://a.example/log" },
    { ...base, id: "early", vendor: "B", effectiveAt: "2025-03-31", changelogUrl: "https://b.example/log" },
  ];
  assert.deepEqual(deadlinesFrom(records), [
    { vendor: "A", changeId: "late", deadline: "2027-02-01", source: "https://a.example/log" },
  ]);
});
