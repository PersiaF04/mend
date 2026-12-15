import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import { workflows } from "../core/fixtures.ts";
import { productCollections } from "../product/db.ts";
import { HISTORY_DAYS } from "./generate.ts";
import { historyCollections, seedHistory } from "./seed.ts";

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("seedHistory writes once, resets cleanly, and leaves the demo collections alone", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_history_seed_${Date.now()}`);
  try {
    const now = new Date("2026-12-15T12:00:00Z");
    assert.equal((await seedHistory(db, "ws-northlight", now)).seeded, true);
    assert.equal((await seedHistory(db, "ws-northlight", now)).seeded, false, "second sign-in is a no-op");
    await seedHistory(db, "ws-northlight", now, { reset: true });
    const h = historyCollections(db);
    assert.equal(await h.runDaily.countDocuments(), workflows().length * HISTORY_DAYS, "no duplicates after a reset");
    assert.equal(await h.pastChanges.countDocuments(), 12);
    assert.equal(await productCollections(db).members.countDocuments({ workspaceId: "ws-northlight" }), 3);
    assert.ok((await productCollections(db).audit.countDocuments({ workspaceId: "ws-northlight", action: "approve" })) >= 12);
    const names = (await db.listCollections({ type: "timeseries" }, { nameOnly: true }).toArray()).map((c) => c.name);
    assert.ok(names.includes("run_daily"));
    for (const demo of ["runs", "fixes", "vendor_changes"]) assert.equal(await db.collection(demo).countDocuments(), 0, demo);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
