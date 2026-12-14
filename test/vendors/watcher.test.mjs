import test from "node:test";
import assert from "node:assert/strict";
import { registerChange } from "../../src/vendors/registry.ts";
import { fsSnapshotStore, watchChangelogs } from "../../src/vendors/watcher.ts";

function fakeFs() {
  const files = new Map();
  return {
    async readFile(path) {
      if (!files.has(path)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return files.get(path);
    },
    async writeFile(path, data) { files.set(path, data); },
    async mkdir() { return undefined; },
  };
}

const makeRecord = (id, vendor, changelogUrl) => ({
  id, vendor, title: id, announcedAt: "2026-01-01", effectiveAt: "2026-06-01",
  changelogUrl, replacements: [], platforms: ["n8n"],
});

registerChange(makeRecord("stripe-rss-watch", "Stripe", "https://docs.stripe.com/changelog.rss"));

test("detects new RSS item and suppresses unchanged polls", async () => {
  const store = fsSnapshotStore("/snaps", fakeFs());
  let body = "<rss><item><title>2026-01-01 Initial release</title></item></rss>";
  const emitted = [];
  const opts = { fetch: async () => body, store, onEvent: (e) => emitted.push(e) };

  assert.deepEqual(await watchChangelogs(opts), []);
  assert.deepEqual(await watchChangelogs(opts), []);

  body = "<rss><item><title>2026-03-31 Basil removes invoice.subscription</title></item>"
    + "<item><title>2026-01-01 Initial release</title></item></rss>";
  const events = await watchChangelogs(opts);
  assert.equal(events.length, 1);
  assert.equal(events[0].vendor, "Stripe");
  assert.equal(events[0].url, "https://docs.stripe.com/changelog.rss");
  assert.match(events[0].summary, /Basil removes invoice\.subscription/);
  assert.deepEqual(emitted, events);
});

test("diffs HTML changelog content and deduplicates shared URLs", async () => {
  const store = fsSnapshotStore("/snaps", fakeFs());
  const records = [
    makeRecord("hs-1", "HubSpot", "https://developers.hubspot.com/changelog"),
    makeRecord("hs-2", "HubSpot", "https://developers.hubspot.com/changelog"),
  ];
  let fetches = 0;
  let html = "<html><body><script>ignore()</script><h2>Old entry</h2><p>Unchanged</p></body></html>";
  const fetch = async () => { fetches += 1; return html; };

  await watchChangelogs({ fetch, store, records });
  assert.equal(fetches, 1);

  html = "<html><body><h2>Pipelines v1 sunset</h2><h2>Old entry</h2><p>Unchanged</p></body></html>";
  const events = await watchChangelogs({ fetch, store, records });
  assert.equal(fetches, 2);
  assert.equal(events.length, 1);
  assert.equal(events[0].summary, "Pipelines v1 sunset");
});
