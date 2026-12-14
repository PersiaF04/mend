import { test } from "node:test";
import assert from "node:assert/strict";
import { postToSlack } from "./post.ts";

const msg = { channel: "#client-alerts", text: "Acme Gym: \"Send invoice\" broke", blocks: [{ type: "divider" }] };
const fakeFetch = (status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) =>
  (async (url: string, init: RequestInit) => ((seen.url = url), (seen.init = init), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;

test("without SLACK_BOT_TOKEN it dry-runs, logs the channel and text, and calls nothing", async () => {
  const lines: string[] = [];
  const fetch = (() => assert.fail("must not call out")) as unknown as typeof globalThis.fetch;
  assert.deepEqual(await postToSlack(msg, { env: {}, fetch, log: (l) => lines.push(l) }), { status: "dry-run" });
  assert.match(lines[0] ?? "", /client-alerts/);
});

test("with a token it posts JSON to chat.postMessage with bearer auth", async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const r = await postToSlack(msg, { env: { SLACK_BOT_TOKEN: "xoxb-test" }, fetch: fakeFetch(200, { ok: true, ts: "1765.1", channel: "C0123ABCD" }, seen) });
  assert.deepEqual(r, { status: "sent", ts: "1765.1", channel: "C0123ABCD" });
  assert.equal(seen.url, "https://slack.com/api/chat.postMessage");
  assert.equal((seen.init?.headers as Record<string, string>).authorization, "Bearer xoxb-test");
  const body = JSON.parse(String(seen.init?.body));
  assert.deepEqual([body.channel, body.text, body.blocks, body.unfurl_links], [msg.channel, msg.text, msg.blocks, false]);
});

test("Slack's ok:false and HTTP errors throw with Slack's error code, never the token", async () => {
  const env = { SLACK_BOT_TOKEN: "xoxb-secret" };
  await assert.rejects(postToSlack(msg, { env, fetch: fakeFetch(200, { ok: false, error: "channel_not_found" }) }), /slack answered channel_not_found/);
  await assert.rejects(postToSlack(msg, { env, fetch: fakeFetch(429, {}) }), (e: Error) => e.message === "slack answered 429");
});
