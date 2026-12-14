import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { changeFor } from "../../src/vendors/registry.ts";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";
import { salesforceApi21To30, salesforceApi31To40 } from "../../src/vendors/records/salesforce-api.ts";
import {
  salesforceSoapLoginRetirement,
  SALESFORCE_OAUTH_TOKEN_ENDPOINT,
  SALESFORCE_SOAP_LOGIN_UNAVAILABLE_FROM,
} from "../../src/vendors/records/salesforce-versions.ts";

test("salesforce-versions record registers on import and is distinct from salesforce-api", () => {
  assert.equal(changeFor("salesforce-soap-login-v31-v64-retirement"), salesforceSoapLoginRetirement);
  assert.equal(salesforceSoapLoginRetirement.vendor, "Salesforce");
  for (const existing of [salesforceApi21To30, salesforceApi31To40]) {
    assert.notEqual(salesforceSoapLoginRetirement.id, existing.id);
    assert.notEqual(salesforceSoapLoginRetirement.changelogUrl, existing.changelogUrl);
  }
});

test("record cites Salesforce Help article 005132110 with verified dates", () => {
  assert.equal(
    salesforceSoapLoginRetirement.changelogUrl,
    "https://help.salesforce.com/s/articleView?id=005132110&type=1",
  );
  assert.equal(salesforceSoapLoginRetirement.announcedAt, "2025-08-25");
  assert.equal(salesforceSoapLoginRetirement.effectiveAt, "2027-06-01");
  assert.ok(salesforceSoapLoginRetirement.announcedAt < salesforceSoapLoginRetirement.effectiveAt);
  assert.deepEqual(salesforceSoapLoginRetirement.platforms, ["n8n", "make", "zapier"]);
});

test("replacements cover Enterprise and Partner SOAP login() for v31.0 through v64.0", () => {
  const byFrom = new Map(salesforceSoapLoginRetirement.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.size, 68);
  assert.equal(SALESFORCE_SOAP_LOGIN_UNAVAILABLE_FROM, "65.0");

  for (const from of [
    "/services/Soap/c/31.0#login",
    "/services/Soap/u/31.0#login",
    "/services/Soap/c/64.0#login",
    "/services/Soap/u/64.0#login",
  ]) {
    const rep = byFrom.get(from);
    assert.ok(rep, `missing replacement for ${from}`);
    assert.equal(rep.to, SALESFORCE_OAUTH_TOKEN_ENDPOINT);
    assert.equal(rep.kind, "remove");
    assert.match(rep.guard ?? "", /OAuth 2\.0/);
  }
  assert.equal(byFrom.get("/services/Soap/c/30.0#login"), undefined);
  assert.equal(byFrom.get("/services/Soap/c/65.0#login"), undefined);
});

test("recorded AutoCua fixture matches contract and record evidence", () => {
  const raw = JSON.parse(
    readFileSync(new URL("./fixtures/salesforce-versions.json", import.meta.url), "utf8"),
  );
  const parsed = AutocuaRawResultSchema.parse(raw);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.url_visited.includes(salesforceSoapLoginRetirement.changelogUrl));
  assert.match(parsed.answer ?? "", /31\.0 through 64\.0/);
  assert.match(parsed.answer ?? "", /\/services\/oauth2\/token/);
});
