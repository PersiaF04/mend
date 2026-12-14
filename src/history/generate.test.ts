import { test } from "node:test";
import assert from "node:assert/strict";
import { workflows } from "../core/fixtures.ts";
import { AuditEventSchema, IncidentSchema, MemberSchema, PastChangeSchema, RunDaySchema } from "../core/types.ts";
import { GUARDED_SINCE_DAYS_AGO, HISTORY_DAYS, TEAM, generateHistory } from "./generate.ts";

const now = new Date("2026-12-15T18:00:00Z");
const h = generateHistory("ws-northlight", now);

test("deterministic for the same day, and every document parses", () => {
  assert.deepEqual(generateHistory("ws-northlight", new Date("2026-12-15T07:00:00Z")), h);
  h.runDays.forEach((d) => RunDaySchema.parse(d));
  h.changes.forEach((c) => PastChangeSchema.parse(c));
  h.incidents.forEach((i) => IncidentSchema.parse(i));
  h.audit.forEach((e) => AuditEventSchema.parse(e));
  h.members.forEach((m) => MemberSchema.parse(m));
  assert.equal(new Set(h.audit.map((e) => e._id)).size, h.audit.length);
});

test("90 days for every workflow, ending yesterday", () => {
  assert.equal(h.runDays.length, workflows().length * HISTORY_DAYS);
  const days = h.runDays.map((d) => d.day.getTime());
  assert.equal(new Date(Math.max(...days)).toISOString(), "2026-12-14T00:00:00.000Z");
  assert.ok(h.runDays.every((d) => d.failed <= d.runs && d.runs > 0));
});

test("12 past changes; unguarded ones spike, guarded ones are caught before customers", () => {
  assert.equal(h.changes.length, 12);
  for (const i of h.incidents) {
    const ago = (now.getTime() - h.changes.find((c) => c._id === i.changeId)!.effectiveAt.getTime()) / 86_400_000;
    assert.equal(i.caughtBeforeCustomers, ago <= GUARDED_SINCE_DAYS_AGO + 1, i._id);
    assert.equal(i.failedRuns > 0, !i.caughtBeforeCustomers, i._id);
    assert.ok(i.detectedAt < i.provenAt && i.provenAt < i.approvedAt);
  }
  const spikeDay = h.changes[0]!.effectiveAt.getTime() - 9 * 3_600_000;
  const day = h.runDays.find((d) => d.meta.workflowId === h.changes[0]!.workflowIds[0] && d.day.getTime() === spikeDay)!;
  assert.ok(day.failed / day.runs > 0.4, "the first unguarded change spikes failures");
});

test("3 named team members fix and approve; the demo workflows are untouched", () => {
  const actors = new Set(h.audit.map((e) => e.actor));
  for (const m of TEAM) assert.ok(actors.has(m.userId), m.name);
  assert.ok(h.incidents.every((i) => i.fixedBy !== i.approvedBy), "nobody approves their own fix");
  assert.ok(!h.incidents.some((i) => /stripe-basil|send-invoice/.test(i._id)));
});
