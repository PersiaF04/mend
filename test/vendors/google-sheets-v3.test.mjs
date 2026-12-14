import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { googleSheetsV3 } from "../../src/vendors/records/google-sheets-v3.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);
const VALID_PLATFORMS = new Set(["n8n", "make", "zapier"]);

test("importing google-sheets-v3 registers the record in the vendor registry", () => {
  assert.equal(changeFor(googleSheetsV3.id), googleSheetsV3);
  assert.ok(allChanges().includes(googleSheetsV3));
});

test("google-sheets-v3 carries verified dates and canonical Google migration docs URL", () => {
  assert.equal(googleSheetsV3.id, "google-sheets-v3-shutdown");
  assert.equal(googleSheetsV3.vendor, "google-sheets");
  assert.match(googleSheetsV3.announcedAt, ISO_DATE);
  assert.match(googleSheetsV3.effectiveAt, ISO_DATE);
  assert.equal(googleSheetsV3.announcedAt, "2019-09-19");
  assert.equal(googleSheetsV3.effectiveAt, "2021-08-02");
  assert.ok(googleSheetsV3.announcedAt < googleSheetsV3.effectiveAt);
  assert.equal(
    googleSheetsV3.changelogUrl,
    "https://developers.google.com/workspace/sheets/api/guides/migration",
  );
  assert.equal(new URL(googleSheetsV3.changelogUrl).protocol, "https:");
});

test("google-sheets-v3 replacements and platforms are well-formed", () => {
  assert.ok(googleSheetsV3.replacements.length >= 4);
  for (const r of googleSheetsV3.replacements) {
    assert.ok(r.from.length > 0);
    assert.ok(VALID_KINDS.has(r.kind), `unexpected kind: ${r.kind}`);
    if (r.kind === "remove") {
      assert.equal(r.to, null);
    } else {
      assert.ok(typeof r.to === "string" && r.to.length > 0);
    }
  }
  const byFrom = new Map(googleSheetsV3.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.get("feeds.worksheets.entry")?.to, "spreadsheets.sheets");
  assert.equal(byFrom.get("feeds.list.entry")?.to, "spreadsheets.values.get");
  assert.equal(byFrom.get("feeds.cells.entry")?.to, "spreadsheets.values.batchGet");
  assert.equal(byFrom.get("feed.visibility")?.to, null);

  assert.ok(googleSheetsV3.platforms.length > 0);
  for (const p of googleSheetsV3.platforms) {
    assert.ok(VALID_PLATFORMS.has(p), `unexpected platform: ${p}`);
  }
});
