import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import type { Failure } from "../core/types.ts";
import { notifyBreak } from "./notify.ts";

const failure: Failure = {
  _id: "f-6214", runId: "exec-6214", workflowId: "3uYBw1cQvJGTzd5G", client: "Acme Gym", platform: "n8n", node: "Map invoice to deal",
  kind: "error", message: "Renewal deal has no subscription id (invoice in_demo_0042)", occurredAt: new Date("2026-12-15T20:15:00Z"),
};
/** Just enough of a Db for loadSettings: one saved settings document, or a read that fails. */
const dbWith = (saved: unknown, fail = false) =>
  ({ collection: () => ({ findOne: async () => { if (fail) throw new Error("atlas down"); return saved; } }) }) as unknown as Db;
const settings = { _id: "ws-1", workspaceId: "ws-1", slackChannel: "#client-alerts", emailRecipients: ["ops@northlight.example"], digest: "weekly", breakAlerts: true, updatedAt: new Date() };
const quiet = { log: () => {} };

test("with nothing configured, both channels are skipped and nothing is called", async () => {
  const fetch = (() => assert.fail("must not call out")) as unknown as typeof globalThis.fetch;
  const r = await notifyBreak(dbWith(null), "ws-1", { failure }, { env: {}, fetch, ...quiet });
  assert.deepEqual(r, { slack: { status: "skipped", reason: "no Slack channel set" }, email: { status: "skipped", reason: "no email recipients set" } });
});

test("configured but without keys, both dry-run", async () => {
  const r = await notifyBreak(dbWith(settings), "ws-1", { failure, workflowName: "Send invoice" }, { env: {}, ...quiet });
  assert.deepEqual([r.slack.status, r.email.status], ["dry-run", "dry-run"]);
});

test("alerts switched off sends nothing", async () => {
  const r = await notifyBreak(dbWith({ ...settings, breakAlerts: false }), "ws-1", { failure }, { env: {}, ...quiet });
  assert.equal(r.slack.status, "skipped");
  assert.equal(r.email.status, "skipped");
});

test("live keys post to Slack and send email; one failing channel doesn't stop the other", async () => {
  const calls: string[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url.includes("slack.com")) return new Response(JSON.stringify({ ok: false, error: "not_in_channel" }));
    assert.equal((init.headers as Record<string, string>)["idempotency-key"], "break:f-6214");
    return new Response(JSON.stringify({ id: "em_1" }));
  }) as unknown as typeof globalThis.fetch;
  const r = await notifyBreak(dbWith(settings), "ws-1", { failure }, { env: { SLACK_BOT_TOKEN: "xoxb-t", RESEND_API_KEY: "re_t" }, fetch, ...quiet });
  assert.deepEqual(r.slack, { status: "error", error: "slack answered not_in_channel" });
  assert.deepEqual(r.email, { status: "sent", id: "em_1" });
  assert.equal(calls.length, 2);
});

test("a settings read failure is reported, never thrown", async () => {
  const r = await notifyBreak(dbWith(null, true), "ws-1", { failure }, { env: {}, ...quiet });
  assert.equal(r.slack.status, "error");
});
