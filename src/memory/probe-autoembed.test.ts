import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import { probeAutoEmbed } from "./probe-autoembed.ts";

// Atlas Local knows the autoEmbed syntax but has no models registered: the probe
// must report that as a result, not throw, and leave nothing behind.
const uri = process.env.MONGODB_TEST_URI;
test("probe reports autoEmbed status without throwing", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 150_000 }, async () => {
  const { client, db } = await connect(uri, `mend_probe_${Date.now()}`);
  try {
    const r = await probeAutoEmbed(db, 60_000);
    assert.equal(typeof r.works, "boolean");
    assert.ok(["create-index", "index-ready", "query", "ok"].includes(r.stage));
    assert.equal(r.works, r.stage === "ok");
    assert.ok(r.detail.length > 0);
    const left = await db.listCollections({ name: /^probe_autoembed_/ }).toArray();
    assert.deepEqual(left, [], "throwaway collection dropped");
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
