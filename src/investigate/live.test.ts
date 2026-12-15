import assert from "node:assert/strict";
import test from "node:test";
import type { Db } from "mongodb";
import { liveChange } from "../server/vendor.ts";
import { changelogUrl, investigateBreak } from "./live.ts";

const ENV = { AUTOCUA_URL: "https://worker.example", AUTOCUA_TOKEN: "t0k", MEND_PUBLIC_URL: "https://mend.example/" };
const BREAK = { failureId: "failure-n8n-2", fieldPath: "renewal.customer_name", change: liveChange() };
const WORKER_REPLY = {
  ok: true, steps: 4, duration_s: 31,
  answer: 'v2 moved it: read renewal.customer.display_name. "The customer_name field now lives under customer.display_name."',
  url_visited: ["https://mend.example/vendor/changelog", "https://mend.example/vendor/changelog#v2"],
};

function fakeDb() {
  const docs: Record<string, Record<string, unknown>[]> = {};
  const db = {
    collection: (name: string) => ({
      findOne: async () => (name === "failures" ? { _id: BREAK.failureId, workspaceId: "ws-demo" } : null),
      insertOne: async (d: Record<string, unknown>) => void (docs[name] ??= []).push(d),
    }),
  } as unknown as Db;
  return { db, docs };
}

const worker = (status: number, body: unknown, seen: string[] = []) =>
  (async (url: string) => (seen.push(url), new Response(JSON.stringify(body), { status }))) as typeof fetch;

test("a live break stores AutoCua's answer and a stage event the projector streams", async () => {
  const { db, docs } = fakeDb();
  const seen: string[] = [];
  const inv = await investigateBreak(db, BREAK, { env: ENV, fetch: worker(200, WORKER_REPLY, seen), log: () => {} });
  assert.deepEqual(seen, ["https://worker.example/crawl"]);
  assert.equal(inv?.via, "autocua");
  assert.equal(inv?.question, "What replaced `renewal.customer_name` in the mend-demo-vendor API?");
  assert.equal(inv?.replacementFieldPath, "renewal.customer.display_name");
  assert.equal(inv?.sourceUrl, "https://mend.example/vendor/changelog#v2");
  assert.deepEqual(docs.investigations, [inv]);
  assert.equal(docs.investigations![0]!.workspaceId, "ws-demo");
  const [ev] = docs.stage_events!;
  assert.equal(ev!.kind, "investigated");
  assert.equal(ev!.investigationId, inv!._id);
  assert.equal(ev!.failureId, BREAK.failureId);
});

test("a failing or unset worker falls back to the recorded answer and logs why, never the token", async () => {
  for (const [env, fetchImpl, reason] of [
    [ENV, worker(503, { error: "autocua environment missing" }), "http"],
    [{ MEND_PUBLIC_URL: ENV.MEND_PUBLIC_URL }, worker(200, WORKER_REPLY), "unset"],
  ] as const) {
    const { db, docs } = fakeDb();
    const logs: string[] = [];
    const inv = await investigateBreak(db, BREAK, { env, fetch: fetchImpl, log: (_l, msg, extra) => logs.push(JSON.stringify({ msg, ...extra })) });
    assert.equal(inv?.via, "recorded");
    assert.equal(inv?.replacementFieldPath, "renewal.customer.display_name");
    assert.equal(inv?.sourceUrl, "https://mend.example/vendor/changelog");
    assert.equal(docs.investigations?.length, 1);
    assert.equal(docs.stage_events?.length, 1);
    assert.match(logs.join("\n"), new RegExp(`"reason":"${reason}"`));
    assert.doesNotMatch(logs.join("\n"), /t0k/);
  }
});

test("changelogUrl prefers VENDOR_CHANGELOG_URL, else Mend's own vendor page", () => {
  assert.equal(changelogUrl({ VENDOR_CHANGELOG_URL: "https://docs.stripe.com/changelog", MEND_PUBLIC_URL: "https://m" }), "https://docs.stripe.com/changelog");
  assert.equal(changelogUrl({ MEND_PUBLIC_URL: "https://m/" }), "https://m/vendor/changelog");
  assert.equal(changelogUrl({}), undefined);
});
