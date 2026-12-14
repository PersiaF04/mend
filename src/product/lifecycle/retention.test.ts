import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, ensureIndexes } from "../../core/db.ts";
import { applyRetention, parseDays, retentionFromEnv, TTL_INDEX } from "./retention.ts";

test("parseDays: unset, empty and 0 keep forever; bad values throw", () => {
  assert.equal(parseDays(undefined, "X"), null);
  assert.equal(parseDays(" ", "X"), null);
  assert.equal(parseDays("0", "X"), null);
  assert.equal(parseDays("30", "X"), 30);
  for (const bad of ["-1", "1.5", "abc", "3651"]) assert.throws(() => parseDays(bad, "X"), /X must be/);
  assert.deepEqual(retentionFromEnv({ MEND_RETENTION_RUNS_DAYS: "14" }), { runs: 14, failures: null });
});

async function mongoUri(): Promise<{ uri: string; stop: () => Promise<void> } | null> {
  if (process.env.MONGODB_TEST_URI) return { uri: process.env.MONGODB_TEST_URI, stop: async () => {} };
  try {
    const { MongoMemoryServer } = await import("mongodb-memory-server-core");
    const s = await MongoMemoryServer.create();
    return { uri: s.getUri(), stop: async () => void (await s.stop()) };
  } catch {
    return null;
  }
}

test("applyRetention sets, changes and removes the runs and failures TTLs", { timeout: 120_000 }, async (t) => {
  const m = await mongoUri();
  if (!m) return t.skip("no MONGODB_TEST_URI and no mongod binary");
  const { client, db } = await connect(m.uri, `mend_retention_${Date.now()}`);
  try {
    const runsTtl = async () => ((await db.listCollections({ name: "runs" }).toArray())[0] as { options?: { expireAfterSeconds?: number } } | undefined)?.options?.expireAfterSeconds;
    const failTtl = async () => (await db.collection("failures").listIndexes().toArray()).find((i) => i.name === TTL_INDEX)?.expireAfterSeconds;

    await applyRetention(db, { runs: 30, failures: 90 }); // nothing exists yet: a no-op, not an error
    await ensureIndexes(db);
    assert.equal(await runsTtl(), undefined, "off by default");

    await applyRetention(db, { runs: 30, failures: 90 });
    assert.equal(await runsTtl(), 30 * 86_400);
    assert.equal(await failTtl(), 90 * 86_400);

    await applyRetention(db, { runs: 7, failures: 14 });
    assert.equal(await runsTtl(), 7 * 86_400);
    assert.equal(await failTtl(), 14 * 86_400);

    await applyRetention(db, { runs: null, failures: null });
    assert.equal(await runsTtl(), undefined);
    assert.equal(await failTtl(), undefined);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
    await m.stop();
  }
});
