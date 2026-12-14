import { test } from "node:test";
import assert from "node:assert/strict";
import { workflows } from "../core/fixtures.ts";
import { affects, calendar } from "./upcoming.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const NOW = new Date("2026-12-15T12:00:00Z");
const wfs = workflows();

test("the calendar lists only changes still to come, soonest first, one per vendor and date", () => {
  const cal = calendar(NOW, wfs);
  assert.ok(cal.length >= 8);
  assert.ok(cal.every((e) => e.daysLeft >= 0 && e.daysLeft <= 365));
  assert.deepEqual(cal.map((e) => e.effectiveAt), cal.map((e) => e.effectiveAt).sort());
  assert.equal(new Set(cal.map((e) => `${e.vendor.toLowerCase()}@${e.effectiveAt}`)).size, cal.length);
  assert.ok(!cal.some((e) => e.vendor === "Stripe"), "Basil is past, not upcoming");
});

test("HubSpot changes reach Acme Gym's welcome flow and Kite SaaS's HubSpot workflows", () => {
  const oauth = calendar(NOW, wfs).find((e) => e.changeId === "hubspot-2027-oauth-v1-sunset")!;
  assert.equal(oauth.daysLeft, 63);
  assert.deepEqual(oauth.clients.map((c) => c.client), ["Acme Gym", "Kite SaaS"]);
  assert.equal(oauth.affectedWorkflows, 3);
  assert.equal(affects("google-sheets", { vendors: ["stripe"], name: "MRR to Google Sheets" }), true);
  assert.equal(affects("Meta", { vendors: ["typeform"], name: "Churn survey" }), false);
});

test("GET /api/vendors/upcoming is scoped to the session's workspace", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ now: () => NOW });
  try {
    await p.db.collection("workflows").insertMany(wfs.map((w) => ({ ...w, workspaceId: "ws-a" })) as never[]);
    await p.db.collection("members").insertMany([
      { _id: "m-a", workspaceId: "ws-a", userId: "github:1", login: "a", role: "viewer", joinedAt: NOW },
      { _id: "m-b", workspaceId: "ws-b", userId: "github:2", login: "b", role: "viewer", joinedAt: NOW },
    ] as never[]);
    const mine = (await p.call("GET", "/api/vendors/upcoming?days=90", undefined, await cookieFor("github:1", "ws-a"))).json;
    assert.ok(mine.length > 0 && mine.every((e: { daysLeft: number }) => e.daysLeft <= 90));
    assert.ok(mine.some((e: { affectedWorkflows: number }) => e.affectedWorkflows > 0));
    const theirs = (await p.call("GET", "/api/vendors/upcoming", undefined, await cookieFor("github:2", "ws-b"))).json;
    assert.ok(theirs.every((e: { affectedWorkflows: number }) => e.affectedWorkflows === 0), "no other tenant's workflows");
  } finally {
    await p.close();
  }
});
