import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, collections } from "../core/db.ts";
import { isDue, sendDueDigests } from "./digest-send.ts";

const TEST_URI = process.env.MONGODB_TEST_URI;
const monday = new Date("2026-12-14T09:00:00Z");
const tuesday = new Date("2026-12-15T09:00:00Z");

test("daily is due every day, weekly on Mondays (UTC), off never", () => {
  assert.deepEqual([isDue("daily", tuesday), isDue("weekly", monday), isDue("weekly", tuesday), isDue("off", monday)], [true, true, false, false]);
});

test("sendDueDigests sends each due workspace's digest to its channel and recipients", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(TEST_URI, `mend_digest_send_${Date.now()}`);
  try {
    const base = { emailRecipients: [] as string[], breakAlerts: true, updatedAt: monday };
    await db.collection("notification_settings").insertMany([
      { ...base, _id: "ws-a", workspaceId: "ws-a", digest: "weekly", slackChannel: "#alerts", emailRecipients: ["ops@a.example"] },
      { ...base, _id: "ws-b", workspaceId: "ws-b", digest: "off", slackChannel: "#b" },
      { ...base, _id: "ws-c", workspaceId: "ws-c", digest: "daily" }, // nowhere to send
    ] as never[]);
    await db.collection("workspaces").insertOne({ _id: "ws-a", name: "Northlight Automation", slug: "northlight", plan: "free", demo: false, createdAt: monday } as never);
    await collections(db).workflows.insertOne({ _id: "wf-a", workspaceId: "ws-a", platform: "n8n", externalId: "x", client: "Acme Gym", name: "Send invoice", version: 1, vendors: [], fieldPaths: [], nodes: [] });
    await collections(db).impacts.insertOne({ _id: "imp-1", changeId: "chg-basil", workflowId: "wf-a", client: "Acme Gym", platform: "n8n", node: "Map", fieldPath: "invoice.subscription", severity: "high", detectedAt: new Date("2026-12-12T09:00:00Z") });

    const posted: string[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      posted.push(`${url} ${String(init.body)}`);
      return new Response(JSON.stringify(url.includes("slack") ? { ok: true, ts: "1" } : { id: "em_1" }));
    }) as unknown as typeof globalThis.fetch;
    const sent = await sendDueDigests(db, monday, { env: { SLACK_BOT_TOKEN: "xoxb-t", RESEND_API_KEY: "re_t" }, fetch, log: () => {} });
    assert.deepEqual(sent, [{ workspaceId: "ws-a", slack: "sent", email: "sent" }]);
    assert.equal(posted.length, 2);
    assert.ok(posted.every((p) => p.includes("Mend digest for Northlight Automation")));
    assert.ok(posted.some((p) => p.includes("1 vendor change caught")));
    assert.deepEqual(await sendDueDigests(db, tuesday, { env: {}, log: () => {} }), [], "weekly isn't due on Tuesday");
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
