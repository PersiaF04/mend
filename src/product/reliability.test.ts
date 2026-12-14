import { test } from "node:test";
import assert from "node:assert/strict";
import { workflows } from "../core/fixtures.ts";
import { ClientReliabilitySchema } from "../core/types.ts";
import { seedHistory } from "../history/seed.ts";
import { demoClients } from "./seed.ts";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

const NOW = new Date("2026-12-15T12:00:00Z");

test("GET /api/clients/:id/reliability: 90-day series, incidents with names, tenant-scoped", { skip: !TEST_URI && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const p = await startProduct({ now: () => NOW });
  try {
    await p.db.collection("clients").insertMany(demoClients(NOW) as never[]);
    await p.db.collection("workflows").insertMany(workflows().map((w) => ({ ...w, workspaceId: "ws-northlight" })) as never[]);
    await p.db.collection("members").insertOne({ _id: "m-v", workspaceId: "ws-northlight", userId: "github:1", login: "v", role: "viewer", joinedAt: NOW } as never);
    await seedHistory(p.db, "ws-northlight", NOW);
    const cookie = await cookieFor("github:1", "ws-northlight");

    const r = ClientReliabilitySchema.parse((await p.call("GET", "/api/clients/cl-bloom-dental/reliability", undefined, cookie)).json);
    assert.equal(r.client.name, "Bloom Dental");
    assert.equal(r.series.length, 90);
    assert.ok(r.uptime90d > 0.98 && r.uptime90d < 1);
    assert.ok(r.incidents.length >= 3);
    assert.ok(r.incidents.every((i) => i.workflow.length && !i.workflow.startsWith("wf-")), "workflow names joined");
    assert.ok(r.incidents.every((i) => ["Priya Shah", "Tom Okafor", "Lena Brandt"].includes(i.approvedBy)));
    assert.deepEqual(r.incidents.map((i) => i.detectedAt.getTime()), r.incidents.map((i) => i.detectedAt.getTime()).sort((a, b) => b - a), "newest first");
    const twilio = r.incidents.find((i) => i.vendor === "twilio")!;
    assert.equal(twilio.caughtBeforeCustomers, false);
    assert.ok(twilio.failedRuns > 0 && twilio.minutesToProvenFix > 60 * 18);

    assert.equal((await p.call("GET", "/api/clients/cl-nope/reliability", undefined, cookie)).status, 404);
    const other = await cookieFor("github:2", "ws-other");
    await p.db.collection("members").insertOne({ _id: "m-o", workspaceId: "ws-other", userId: "github:2", login: "o", role: "owner", joinedAt: NOW } as never);
    assert.equal((await p.call("GET", "/api/clients/cl-bloom-dental/reliability", undefined, other)).status, 404, "never another tenant's client");
  } finally {
    await p.close();
  }
});
