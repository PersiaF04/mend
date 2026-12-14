import test from "node:test";
import assert from "node:assert/strict";
import { exchangeWebServicesRecord } from "../../src/vendors/records/exchange-web-services.ts";
import { changeFor } from "../../src/vendors/registry.ts";

test("EWS shutdown record registers and is dated", () => {
  assert.equal(changeFor("exchange-web-services-shutdown"), exchangeWebServicesRecord);
  assert.equal(exchangeWebServicesRecord.effectiveAt, "2027-04-01");
  assert.equal(exchangeWebServicesRecord.replacements[0].kind, "remove");
});
