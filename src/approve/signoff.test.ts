// The sign-off data shape: signoffData() renders every string a surface needs
// (workflow label, breakage, patch pairs, proof line, reach line, verdict) from
// the contract docs, deriving reach from impacts unless given explicit counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fix } from "../core/types.ts";
import { signoffData } from "./signoff.ts";

const failure = {
  client: "Acme Gym",
  platform: "n8n",
  node: "Send invoice",
  message: "Cannot read properties of undefined (reading 'subscription')",
};

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-acme-n8n-send-invoice",
  failureId: "fail-1",
  changeId: "ch-stripe-basil",
  kind: "structural",
  summary: "Read the subscription id from its new home.",
  searchText: "stripe basil invoice.subscription",
  patches: [
    {
      node: "Send invoice",
      before: "invoice.subscription",
      after: "invoice.parent.subscription_details.subscription",
    },
    { node: "Email member", before: "invoice.subscription.id", after: "invoice.parent.subscription_details.subscription" },
  ],
  createdAt: new Date("2025-12-15T09:00:00Z"),
};

const impacts = [
  { client: "Acme Gym", platform: "n8n" },
  { client: "Bolt Plumbing", platform: "make" },
  { client: "Cobalt Yoga", platform: "zapier" },
];

test("renders every field a surface needs from realistic contract docs", () => {
  const data = signoffData(failure, fix, { passed: 50, failed: 0, verdict: "green" }, impacts);
  assert.deepEqual(data, {
    workflowLabel: "wf-acme-n8n-send-invoice",
    breakage: {
      client: "Acme Gym",
      platform: "n8n",
      node: "Send invoice",
      error: "Cannot read properties of undefined (reading 'subscription')",
    },
    patchPairs: [
      {
        node: "Send invoice",
        before: "invoice.subscription",
        after: "invoice.parent.subscription_details.subscription",
      },
      { node: "Email member", before: "invoice.subscription.id", after: "invoice.parent.subscription_details.subscription" },
    ],
    proofLine: "50/50 replayed runs pass",
    reachLine: "3 workflows · 3 clients · 3 platforms",
    verdict: "green",
  });
});

test("derives reach from impacts when no reach is given", () => {
  const data = signoffData(failure, fix, { passed: 50, failed: 0 }, impacts);
  assert.equal(data.reachLine, "3 workflows · 3 clients · 3 platforms");
});

test("explicit reach overrides the counts derived from impacts", () => {
  const data = signoffData(failure, fix, { passed: 50, failed: 0 }, impacts, {
    workflows: 7,
    clients: 5,
    platforms: 2,
  });
  assert.equal(data.reachLine, "7 workflows · 5 clients · 2 platforms");
});

test("a missing verdict falls back to red when any run failed", () => {
  const data = signoffData(failure, fix, { passed: 49, failed: 1 }, impacts);
  assert.equal(data.verdict, "red");
  assert.equal(data.proofLine, "49/50 replayed runs pass");
});
