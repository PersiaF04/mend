import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import type { Failure, NotificationSettings } from "../core/types.ts";
import { alertKey, alertOnFailure, dispatchBreakAlert, type AlertDeps } from "./dispatch.ts";
import { defaultSettings } from "./settings.ts";

const failure: Failure = {
  _id: "failure-n8n-1", runId: "run-n8n-1", workspaceId: "ws-a", workflowId: "wf-1", client: "Acme Gym", platform: "n8n",
  node: "Map invoice to deal", kind: "error", message: "no subscription id", fieldPath: "invoice.subscription", changeId: "chg-basil", occurredAt: new Date("2026-12-15T19:02:00Z"),
};

function deps(s: Partial<NotificationSettings>, opts: { slackFails?: boolean } = {}) {
  const sent = { slack: [] as string[], email: [] as string[][] };
  const claimed = new Set<string>();
  const d: AlertDeps = {
    settings: async (ws) => ({ ...defaultSettings(ws), ...s }),
    claim: async (k) => !claimed.has(k) && Boolean(claimed.add(k)),
    workflowName: async () => "Send invoice",
    slack: async (m) => (opts.slackFails ? Promise.reject(new Error("channel_not_found")) : (sent.slack.push(m.channel), { status: "sent", ts: "1", channel: m.channel })),
    email: async (e) => (sent.email.push(e.to), { status: "sent", id: "e1" }),
    env: {},
  };
  return { d, sent };
}

test("#372: break alerts off, or no destination set, sends nothing", async () => {
  const off = deps({ breakAlerts: false, slackChannel: "#alerts", emailRecipients: ["ops@acme.example"] });
  assert.deepEqual(await dispatchBreakAlert(failure, off.d), { status: "off" });
  const nowhere = deps({});
  assert.deepEqual(await dispatchBreakAlert(failure, nowhere.d), { status: "no-destination" });
  assert.deepEqual([off.sent, nowhere.sent], [{ slack: [], email: [] }, { slack: [], email: [] }]);
});

test("#372: Slack only", async () => {
  const { d, sent } = deps({ slackChannel: "#alerts" });
  assert.deepEqual(await dispatchBreakAlert(failure, d), { status: "sent", key: alertKey(failure, "ws-a"), slack: "sent" });
  assert.deepEqual(sent, { slack: ["#alerts"], email: [] });
});

test("#372: email only", async () => {
  const { d, sent } = deps({ emailRecipients: ["ops@acme.example"] });
  const out = await dispatchBreakAlert(failure, d);
  assert.deepEqual([out.status, "email" in out && out.email, "slack" in out], ["sent", "sent", false]);
  assert.deepEqual(sent.email, [["ops@acme.example"]]);
});

test("#372: both, then a burst of the same break sends nothing more", async () => {
  const { d, sent } = deps({ slackChannel: "#alerts", emailRecipients: ["ops@acme.example"] });
  assert.equal((await dispatchBreakAlert(failure, d)).status, "sent");
  for (const n of [2, 3, 4]) assert.deepEqual(await dispatchBreakAlert({ ...failure, _id: `failure-n8n-${n}` }, d), { status: "duplicate" });
  assert.deepEqual(sent, { slack: ["#alerts"], email: [["ops@acme.example"]] });
});

test("#372: a failed Slack post still emails and never throws; MEND_BREAK_ALERTS=0 turns it off", async () => {
  const { d, sent } = deps({ slackChannel: "#alerts", emailRecipients: ["ops@acme.example"] }, { slackFails: true });
  const out = await dispatchBreakAlert(failure, d);
  assert.deepEqual(["slack" in out && out.slack, "email" in out && out.email], ["failed", "sent"]);
  assert.equal(sent.email.length, 1);
  assert.deepEqual(await dispatchBreakAlert(failure, { ...d, env: { MEND_BREAK_ALERTS: "0" } }), { status: "disabled" });
});

test("#372: a failure with no change is keyed on its workflow, field and day; unstamped is the demo's", () => {
  const { changeId: _c, workspaceId: _w, ...plain } = failure;
  assert.equal(alertKey(plain, "demo"), "demo:wf-1:invoice.subscription:2026-12-15");
});

test("#372: the ingest hook never throws, even when the database does", async () => {
  const db = { collection: () => ({ findOne: async () => { throw new Error("atlas down"); } }) } as unknown as Db;
  const logged: string[] = [];
  let work: Promise<unknown> | undefined;
  alertOnFailure(db, { ...deps({}).d, log: (_l, msg) => void logged.push(msg) }, (p) => (work = p))("failure-x");
  await work;
  assert.deepEqual(logged, ["break alert failed"]);
});
