// Approval expiry guard: checkFresh reports a request's age against the window
// (boundary counts as fresh, clock skew counts as fresh), and freshDecide lets a
// fresh decision reach the approver while a stale one is refused without a call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WINDOW_MS, checkFresh, freshDecide, type ApprovalRequest } from "./expiry.ts";

const requestedAt = new Date("2025-12-15T09:00:00Z");
const request: ApprovalRequest = { fixId: "fix-1", proofId: "proof-1", requestedAt };

const recordingApprover = (calls: ApprovalRequest[]) => ({
  async decide(input: ApprovalRequest) {
    calls.push(input);
    return { applied: true };
  },
});

test("inside the window the decision reaches the approver", async () => {
  const calls: ApprovalRequest[] = [];
  const now = new Date(requestedAt.getTime() + 10 * 60_000);
  const out = await freshDecide(recordingApprover(calls), request, { now });
  assert.equal(out.expired, false);
  if (!out.expired) assert.deepEqual(out.result, { applied: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0], request);
});

test("outside the window the decision never reaches the approver", async () => {
  const calls: ApprovalRequest[] = [];
  const now = new Date(requestedAt.getTime() + DEFAULT_WINDOW_MS + 1);
  const out = await freshDecide(recordingApprover(calls), request, { now });
  assert.equal(out.expired, true);
  if (out.expired) assert.equal(out.ageMs, DEFAULT_WINDOW_MS + 1);
  assert.equal(calls.length, 0);
});

test("exactly at the window boundary the request is still fresh", async () => {
  const now = new Date(requestedAt.getTime() + DEFAULT_WINDOW_MS);
  assert.deepEqual(checkFresh(request, { now }), { fresh: true, ageMs: DEFAULT_WINDOW_MS });
  const calls: ApprovalRequest[] = [];
  const out = await freshDecide(recordingApprover(calls), request, { now });
  assert.equal(out.expired, false);
  assert.equal(calls.length, 1);
});

test("a negative age (now before requestedAt, clock skew) counts as fresh", async () => {
  const now = new Date(requestedAt.getTime() - 5_000);
  const { fresh, ageMs } = checkFresh(request, { now });
  assert.equal(fresh, true);
  assert.equal(ageMs, -5_000);
  const calls: ApprovalRequest[] = [];
  const out = await freshDecide(recordingApprover(calls), request, { now });
  assert.equal(out.expired, false);
});

test("a custom windowMs replaces the default window", async () => {
  const calls: ApprovalRequest[] = [];
  const approver = recordingApprover(calls);
  const windowMs = 60_000;
  const stale = await freshDecide(approver, request, {
    windowMs,
    now: new Date(requestedAt.getTime() + windowMs + 1),
  });
  assert.equal(stale.expired, true);
  assert.equal(calls.length, 0);
  const fresh = await freshDecide(approver, request, {
    windowMs,
    now: new Date(requestedAt.getTime() + windowMs),
  });
  assert.equal(fresh.expired, false);
  assert.equal(calls.length, 1);
});
