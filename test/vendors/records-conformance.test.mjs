import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerChange, changeFor, allChanges } from "../../src/vendors/registry.ts";

const RECORDS_DIR = resolve(fileURLToPath(new URL("../../src/vendors/records", import.meta.url)));
const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);
const VALID_PLATFORMS = new Set(["n8n", "make", "zapier"]);

function parseIsoDate(value, field, label) {
  assert.equal(typeof value, "string", `${label}: ${field} must be a string`);
  const match = ISO_DATE.exec(value);
  assert.ok(match, `${label}: ${field} must be an ISO date (${value})`);
  const [, y, m, d] = match.map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  assert.equal(
    check.getUTCFullYear() === y && check.getUTCMonth() + 1 === m && check.getUTCDate() === d,
    true,
    `${label}: ${field} is not a real calendar date (${value})`,
  );
  const ms = Date.parse(value);
  assert.ok(Number.isFinite(ms), `${label}: ${field} could not be parsed (${value})`);
  return ms;
}

function assertRecordConformance(record, label) {
  assert.ok(record && typeof record === "object", `${label}: record must be an object`);
  assert.equal(typeof record.id, "string", `${label}: id must be a string`);
  assert.match(record.id, KEBAB_CASE, `${label}: id must be kebab-case (${record.id})`);
  assert.ok(typeof record.vendor === "string" && record.vendor.trim().length > 0, `${label}: vendor required`);
  assert.ok(typeof record.title === "string" && record.title.trim().length > 0, `${label}: title required`);

  const announced = parseIsoDate(record.announcedAt, "announcedAt", label);
  const effective = parseIsoDate(record.effectiveAt, "effectiveAt", label);
  assert.ok(effective >= announced, `${label}: effectiveAt (${record.effectiveAt}) < announcedAt (${record.announcedAt})`);

  assert.equal(typeof record.changelogUrl, "string", `${label}: changelogUrl must be a string`);
  let url;
  assert.doesNotThrow(() => { url = new URL(record.changelogUrl); }, `${label}: invalid changelogUrl`);
  assert.equal(url.protocol, "https:", `${label}: changelogUrl must use https`);
  assert.ok(url.hostname.length > 0, `${label}: changelogUrl must have a hostname`);

  assert.ok(Array.isArray(record.replacements) && record.replacements.length > 0, `${label}: replacements must be non-empty`);
  for (const [i, rep] of record.replacements.entries()) {
    assert.ok(rep && typeof rep === "object", `${label}: replacements[${i}] must be an object`);
    assert.ok(typeof rep.from === "string" && rep.from.trim().length > 0, `${label}: replacements[${i}].from required`);
    assert.ok(rep.to === null || (typeof rep.to === "string" && rep.to.trim().length > 0), `${label}: replacements[${i}].to must be string or null`);
    assert.ok(VALID_KINDS.has(rep.kind), `${label}: replacements[${i}].kind invalid (${rep.kind})`);
    if (rep.guard !== undefined) {
      assert.ok(typeof rep.guard === "string" && rep.guard.trim().length > 0, `${label}: replacements[${i}].guard must be non-empty`);
    }
  }

  assert.ok(Array.isArray(record.platforms) && record.platforms.length > 0, `${label}: platforms must be non-empty`);
  for (const p of record.platforms) {
    assert.ok(VALID_PLATFORMS.has(p), `${label}: invalid platform (${p})`);
  }
}

function extractRecords(mod) {
  const found = [];
  const seen = new Set();
  const collect = (value) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) collect(item);
      return;
    }
    if (!seen.has(value)) {
      seen.add(value);
      found.push(value);
    }
  };
  for (const value of Object.values(mod)) collect(value);
  return found;
}

function listRecordFiles() {
  if (!existsSync(RECORDS_DIR)) return [];
  return readdirSync(RECORDS_DIR)
    .filter((f) => /\.(?:ts|mjs|js)$/.test(f) && !f.endsWith(".d.ts") && !f.includes(".test."))
    .sort();
}

test("all files in src/vendors/records/ export conformant VendorChangeRecords", async () => {
  const files = listRecordFiles();
  const seenObjects = new Set();
  const seenIds = new Map();

  for (const file of files) {
    const mod = await import(pathToFileURL(join(RECORDS_DIR, file)).href);
    const records = extractRecords(mod);
    assert.ok(records.length > 0, `${file}: must export at least one VendorChangeRecord`);

    for (const record of records) {
      if (seenObjects.has(record)) continue;
      seenObjects.add(record);
      assertRecordConformance(record, file);
      assert.ok(!seenIds.has(record.id), `${file}: duplicate id "${record.id}" (already in ${seenIds.get(record.id)})`);
      seenIds.set(record.id, file);
      registerChange(record);
      assert.equal(changeFor(record.id), record);
      assert.ok(allChanges().includes(record));
    }
  }
});

test("conformance checker accepts valid records and rejects violations", () => {
  const valid = {
    id: "stripe-basil-invoice-subscription",
    vendor: "Stripe",
    title: "Stripe Basil removes invoice.subscription",
    announcedAt: "2025-03-31",
    effectiveAt: "2025-03-31",
    changelogUrl: "https://docs.stripe.com/changelog/basil",
    replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription", kind: "move" }],
    platforms: ["n8n", "make", "zapier"],
  };
  assert.doesNotThrow(() => assertRecordConformance(valid, "valid"));
  assert.throws(() => assertRecordConformance({ ...valid, id: "Stripe_Basil" }, "bad-id"));
  assert.throws(() => assertRecordConformance({ ...valid, announcedAt: "2026-02-30" }, "bad-date"));
  assert.throws(() => assertRecordConformance({ ...valid, announcedAt: "2026-06-01", effectiveAt: "2026-05-01" }, "date-order"));
  assert.throws(() => assertRecordConformance({ ...valid, changelogUrl: "http://docs.stripe.com/changelog" }, "http-url"));
  assert.throws(() => assertRecordConformance({ ...valid, replacements: [] }, "empty-replacements"));
  assert.throws(() => assertRecordConformance({ ...valid, replacements: [{ from: "a", to: "b", kind: "rewrite" }] }, "bad-kind"));
  assert.throws(() => assertRecordConformance({ ...valid, platforms: ["unknown"] }, "bad-platform"));
});
