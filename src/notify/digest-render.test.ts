import { test } from "node:test";
import assert from "node:assert/strict";
import type { Digest } from "./digest.ts";
import { renderDigest } from "./digest-render.ts";

const base: Digest = {
  workspaceId: "ws-northlight", from: new Date("2026-12-07T20:00:00Z"), to: new Date("2026-12-14T20:00:00Z"),
  changes: [], workflowsFlagged: 0, breaks: 0, silentBreaks: 0, fixesProven: 0, runsReplayed: 0, approved: 0, rejected: 0, applied: 0,
};

test("a quiet week says nothing broke", () => {
  const r = renderDigest(base, "Northlight Automation");
  assert.equal(r.subject, "Mend digest for Northlight Automation, 7 Dec to 14 Dec");
  assert.match(r.text, /A quiet stretch: no vendor change touched/);
  assert.equal(r.blocks.length, 2);
});

test("a busy week counts changes, breaks, proofs and decisions, with plurals right", () => {
  const d: Digest = {
    ...base,
    changes: [{ changeId: "chg-stripe-basil", title: "Stripe: Basil removes invoice.subscription", workflows: 3, clients: ["Acme Gym", "Bloom Florist", "Coast Dental"] }],
    workflowsFlagged: 3, breaks: 1, silentBreaks: 1, fixesProven: 1, runsReplayed: 5, approved: 1, rejected: 0, applied: 1,
  };
  const r = renderDigest(d, "Northlight Automation");
  assert.match(r.text, /1 vendor change caught, touching 3 workflows\./);
  assert.match(r.text, /1 break and 1 silent wrong-data run seen\./);
  assert.match(r.text, /1 fix proven on 5 replayed runs\./);
  assert.match(r.text, /1 fix approved \(1 applied\), 0 rejected\./);
  assert.match(r.text, /- Stripe: Basil removes invoice\.subscription: 3 workflows for Acme Gym, Bloom Florist, Coast Dental/);
  assert.equal(r.blocks.length, 3);
});

test("names are escaped and long lists are capped", () => {
  const changes = Array.from({ length: 12 }, (_, i) => ({ changeId: `c${i}`, title: `<b>V${i}</b>`, workflows: 1, clients: ["<!here>"] }));
  const r = renderDigest({ ...base, changes, workflowsFlagged: 12 }, "<i>Agency</i>");
  assert.doesNotMatch(r.html, /<b>V|<i>Agency/);
  assert.doesNotMatch(JSON.stringify(r.blocks), /<!here>/);
  assert.match(r.text, /…and 2 more/);
});
