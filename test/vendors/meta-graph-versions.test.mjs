import test from "node:test";
import assert from "node:assert/strict";
import { changeFor } from "../../src/vendors/registry.ts";
import {
  metaGraphVersionsRecord,
  META_GRAPH_SAFE_VERSION,
} from "../../src/vendors/records/meta-graph-versions.ts";

test("meta-graph-versions record registers on import", () => {
  assert.equal(changeFor("meta-graph-versions"), metaGraphVersionsRecord);
  assert.equal(metaGraphVersionsRecord.vendor, "Meta");
});

test("record cites Meta's canonical Graph API versions changelog and v21.0 cutoff", () => {
  assert.equal(
    metaGraphVersionsRecord.changelogUrl,
    "https://developers.facebook.com/docs/graph-api/changelog/versions/",
  );
  assert.equal(metaGraphVersionsRecord.announcedAt, "2025-01-21");
  assert.equal(metaGraphVersionsRecord.effectiveAt, "2027-01-21");
  assert.ok(metaGraphVersionsRecord.announcedAt < metaGraphVersionsRecord.effectiveAt);
  assert.deepEqual(metaGraphVersionsRecord.platforms, ["n8n", "make", "zapier"]);
});

test("replacements cover expired 2026 and scheduled 2027–2028 Graph API versions", () => {
  const byFrom = new Map(metaGraphVersionsRecord.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.size, 8);

  const expectedExpirations = [
    ["v18.0", "2026-01-26"],
    ["v19.0", "2026-05-21"],
    ["v20.0", "2026-09-24"],
    ["v21.0", "2027-01-21"],
    ["v22.0", "2027-05-20"],
    ["v23.0", "2027-10-08"],
    ["v24.0", "2028-02-18"],
    ["v25.0", "2028-07-29"],
  ];

  for (const [version, expiresAt] of expectedExpirations) {
    const rep = byFrom.get(`https://graph.facebook.com/${version}`);
    assert.ok(rep, `missing replacement for ${version}`);
    assert.equal(rep.to, `https://graph.facebook.com/${META_GRAPH_SAFE_VERSION}`);
    assert.equal(rep.kind, "move");
    assert.match(rep.guard ?? "", new RegExp(expiresAt));
  }

  assert.equal(byFrom.get(`https://graph.facebook.com/${META_GRAPH_SAFE_VERSION}`), undefined);
});
