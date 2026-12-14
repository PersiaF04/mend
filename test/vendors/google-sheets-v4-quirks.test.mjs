import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { googleSheetsV3 } from "../../src/vendors/records/google-sheets-v3.ts";
import { googleSheetsV4Quirks } from "../../src/vendors/records/google-sheets-v4-quirks.ts";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);
const VALID_PLATFORMS = new Set(["n8n", "make", "zapier"]);

test("importing google-sheets-v4-quirks registers the record in the vendor registry", () => {
  assert.equal(changeFor(googleSheetsV4Quirks.id), googleSheetsV4Quirks);
  assert.ok(allChanges().includes(googleSheetsV4Quirks));
});

test("google-sheets-v4-quirks carries verified dates, URL, and distinct replacements from v3 shutdown", () => {
  assert.equal(googleSheetsV4Quirks.id, "google-sheets-v4-quirks");
  assert.equal(googleSheetsV4Quirks.vendor, "google-sheets");
  assert.match(googleSheetsV4Quirks.announcedAt, ISO_DATE);
  assert.match(googleSheetsV4Quirks.effectiveAt, ISO_DATE);
  assert.equal(googleSheetsV4Quirks.announcedAt, "2016-05-18");
  assert.equal(googleSheetsV4Quirks.effectiveAt, "2021-08-02");
  assert.ok(googleSheetsV4Quirks.announcedAt < googleSheetsV4Quirks.effectiveAt);
  assert.equal(
    googleSheetsV4Quirks.changelogUrl,
    "https://developers.google.com/workspace/sheets/api/guides/values",
  );

  const v3Froms = new Set(googleSheetsV3.replacements.map((r) => r.from));
  assert.ok(googleSheetsV4Quirks.replacements.length >= 4);
  for (const r of googleSheetsV4Quirks.replacements) {
    assert.ok(!v3Froms.has(r.from), `duplicate replacement from v3 record: ${r.from}`);
    assert.ok(VALID_KINDS.has(r.kind), `unexpected kind: ${r.kind}`);
    if (r.kind === "remove") assert.equal(r.to, null);
    else assert.ok(typeof r.to === "string" && r.to.length > 0);
  }
  for (const p of googleSheetsV4Quirks.platforms) {
    assert.ok(VALID_PLATFORMS.has(p), `unexpected platform: ${p}`);
  }
});

test("recorded fixture conforms to AutoCua result contract and cites canonical Google docs", () => {
  const fixturePath = new URL("./fixtures/google-sheets-v4-quirks.json", import.meta.url);
  const raw = JSON.parse(readFileSync(fixturePath, "utf8"));
  const parsed = AutocuaRawResultSchema.parse(raw);

  assert.equal(parsed.ok, true);
  assert.ok(parsed.url_visited.includes(googleSheetsV4Quirks.changelogUrl));
  assert.match(parsed.answer ?? "", /includeGridData/i);
  assert.match(parsed.answer ?? "", /SERIAL_NUMBER/);
  assert.match(parsed.answer ?? "", /A1 notation/i);
});
