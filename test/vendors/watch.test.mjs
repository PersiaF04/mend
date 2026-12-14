import test from "node:test";
import assert from "node:assert/strict";
import "../../src/vendors/records/stripe-basil.ts";
import "../../src/vendors/records/hubspot-pipelines-v1.ts";
import { allChanges } from "../../src/vendors/registry.ts";
import { memorySnapshotStore, runWatchCycle, sourcesFromRecords, startWatchSchedule } from "../../src/vendors/watch/index.ts";

const makeRecord = (id, vendor, changelogUrl, platforms = ["n8n"]) => ({
  id, vendor, title: id, announcedAt: "2026-01-01", effectiveAt: "2026-06-01", changelogUrl, replacements: [], platforms,
});

test("sourcesFromRecords maps registered records and merges shared URLs", () => {
  const registered = sourcesFromRecords();
  assert.ok(registered.some((s) => s.recordIds.includes("stripe-basil-invoice-subscription")));
  assert.equal(registered.flatMap((s) => s.recordIds).length, allChanges().length);

  const merged = sourcesFromRecords([
    makeRecord("hs-1", "HubSpot", "https://developers.hubspot.com/changelog", ["n8n"]),
    makeRecord("hs-2", "HubSpot", "https://developers.hubspot.com/changelog", ["make", "zapier"]),
  ]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].recordIds, ["hs-1", "hs-2"]);
  assert.deepEqual(merged[0].platforms, ["n8n", "make", "zapier"]);
});

test("runWatchCycle emits normalized investigate events on changelog diff", async () => {
  const store = memorySnapshotStore();
  const records = [makeRecord("stripe-basil", "Stripe", "https://docs.stripe.com/changelog", ["n8n", "zapier"])];
  let html = "<html><body><h2>2025-01-01 Baseline</h2></body></html>";
  const emitted = [];
  const opts = {
    fetch: async () => html, store, records,
    now: () => new Date("2026-12-14T20:00:00.000Z"),
    onChange: async (e) => { emitted.push(e); },
  };
  assert.deepEqual(await runWatchCycle(opts), []);
  html = "<html><body><h2>invoice.subscription moved under invoice.parent</h2><h2>2025-01-01 Baseline</h2></body></html>";
  await assert.rejects(() => runWatchCycle({ ...opts, onChange: async () => { throw new Error("sink down"); } }), /sink down/);
  const events = await runWatchCycle(opts);
  assert.equal(events.length, 1);
  assert.deepEqual(
    { vendor: events[0].vendor, url: events[0].url, seedUrl: events[0].seedUrl, kind: events[0].kind, recordIds: events[0].recordIds, platforms: events[0].platforms, detectedAt: events[0].detectedAt },
    { vendor: "Stripe", url: "https://docs.stripe.com/changelog", seedUrl: "https://docs.stripe.com/changelog", kind: "move", recordIds: ["stripe-basil"], platforms: ["n8n", "zapier"], detectedAt: "2026-12-14T20:00:00.000Z" },
  );
  assert.match(events[0].task, /^Investigate Stripe changelog change:/);
  assert.deepEqual(emitted, events);
});

test("startWatchSchedule polls, forwards scheduled errors, and stops cleanly", async () => {
  assert.throws(() => startWatchSchedule({ fetch: async () => "", intervalMs: 0 }), RangeError);
  let body = "<rss><item><title>Init</title></item></rss>";
  const handle = startWatchSchedule({
    fetch: async () => body,
    records: [makeRecord("s1", "Stripe", "https://stripe.test/rss")],
    intervalMs: 60_000,
  });
  try {
    assert.deepEqual(await handle.tick(), []);
    body = "<rss><item><title>Field removed in v2</title></item><item><title>Init</title></item></rss>";
    const events = await handle.tick();
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, "remove");
  } finally { handle.stop(); }
  assert.deepEqual(await handle.tick(), []);

  let caught;
  const errHandle = startWatchSchedule({
    fetch: async () => { throw new Error("fetch down"); },
    records: [makeRecord("s2", "Stripe", "https://stripe.test/err")],
    intervalMs: 60_000, immediate: true,
    onError: (err) => { caught = err; },
  });
  await new Promise((r) => setImmediate(r));
  errHandle.stop();
  assert.match(String(caught), /fetch down/);
});
