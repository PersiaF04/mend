import test from "node:test";
import assert from "node:assert/strict";
import { googleAdsV23Record } from "../../src/vendors/records/google-ads-v23.ts";
import { changeFor } from "../../src/vendors/registry.ts";

test("google ads v23 sunset record registers and is dated", () => {
  assert.equal(changeFor("google-ads-v23-sunset"), googleAdsV23Record);
  assert.equal(googleAdsV23Record.effectiveAt, "2027-02-01");
  assert.match(googleAdsV23Record.changelogUrl, /^https:\/\//);
});
