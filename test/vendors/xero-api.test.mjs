import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { xeroAccountingBroadScopes } from "../../src/vendors/records/xero-api.ts";
import { parseAutocuaOutput } from "../../src/investigate/autocua.ts";

const FIXTURE_URL = new URL("./fixtures/xero-api.json", import.meta.url);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

test("registers xero-accounting-broad-scopes-deprecation on import", () => {
  assert.equal(
    changeFor("xero-accounting-broad-scopes-deprecation"),
    xeroAccountingBroadScopes,
  );
  assert.ok(allChanges().includes(xeroAccountingBroadScopes));
});

test("records verified Xero changelog dates and canonical URL", () => {
  assert.equal(xeroAccountingBroadScopes.vendor, "Xero");
  assert.equal(xeroAccountingBroadScopes.announcedAt, "2026-08-06");
  assert.equal(xeroAccountingBroadScopes.effectiveAt, "2027-09-13");
  assert.match(xeroAccountingBroadScopes.announcedAt, ISO_DATE);
  assert.match(xeroAccountingBroadScopes.effectiveAt, ISO_DATE);
  assert.ok(xeroAccountingBroadScopes.announcedAt < xeroAccountingBroadScopes.effectiveAt);
  assert.equal(xeroAccountingBroadScopes.changelogUrl, "https://developer.xero.com/changelog");
  assert.deepEqual(xeroAccountingBroadScopes.platforms, ["n8n", "make", "zapier"]);
});

test("maps deprecated broad scopes to Xero granular scopes", () => {
  const byFrom = new Map(xeroAccountingBroadScopes.replacements.map((r) => [r.from, r]));

  assert.equal(
    byFrom.get("accounting.transactions")?.to,
    "accounting.invoices accounting.payments accounting.banktransactions accounting.manualjournals",
  );
  assert.equal(
    byFrom.get("accounting.transactions.read")?.to,
    "accounting.invoices.read accounting.payments.read accounting.banktransactions.read accounting.manualjournals.read",
  );
  assert.match(
    byFrom.get("accounting.reports.read")?.to ?? "",
    /accounting\.reports\.profitandloss\.read/,
  );

  for (const rep of xeroAccountingBroadScopes.replacements) {
    assert.equal(rep.kind, "move");
    assert.ok(rep.guard && rep.guard.length > 0);
  }
});

test("recorded autocua fixture parses into a valid Investigation", () => {
  const raw = readFileSync(FIXTURE_URL, "utf8");
  const inv = parseAutocuaOutput(raw, xeroAccountingBroadScopes.changelogUrl);

  assert.equal(inv.sourceUrl, xeroAccountingBroadScopes.changelogUrl);
  assert.match(inv.answer, /accounting\.transactions/);
  assert.match(inv.answer, /13 September 2027/);
  assert.match(inv.quote, /Broad scopes for the Accounting API/);
});
