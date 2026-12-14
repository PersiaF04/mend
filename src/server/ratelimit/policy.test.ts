import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../../core/db.ts";
import { PRODUCT } from "../../product/db.ts";
import { match, policies } from "./policy.ts";
import { memoryCounter, mongoCounter } from "./window.ts";

test("each sensitive route has its own policy; other routes and health checks have none", () => {
  const list = policies({});
  const name = (m: string, p: string) => match(list, m, p)?.name;
  assert.equal(name("GET", "/api/auth/github/start"), "signin");
  assert.equal(name("GET", "/api/auth/github/callback"), "oauth_callback");
  assert.equal(name("POST", "/api/auth/demo"), "demo_signin");
  assert.equal(name("POST", "/api/ingest/n8n"), "ingest");
  assert.equal(name("POST", "/api/approvals"), "approve");
  assert.equal(name("POST", "/api/approvals/rollback"), "approve");
  assert.equal(name("POST", "/api/incidents/chg-1/decision"), "approve");
  assert.equal(name("GET", "/api/share/abc123"), "share");
  assert.equal(name("POST", "/api/connections/c-1/test"), "test_connection");
  for (const p of ["/healthz", "/readyz", "/api/healthz", "/api/version"]) assert.equal(name("GET", p), undefined);
  assert.equal(name("GET", "/api/approvals"), undefined);
  assert.equal(name("GET", "/api/workflows"), undefined);
});

test("defaults are generous enough for a room of phones on one venue IP", () => {
  for (const p of policies({})) assert.ok(p.perIp >= 60, `${p.name} allows ${p.perIp}/min per IP`);
});

test("env overrides a policy as ip/session/window, and ignores a malformed value", () => {
  const env = { MEND_RL_APPROVE: "5/2/10", MEND_RL_INGEST: "lots", MEND_RL_SHARE: "1/1/0" };
  const byName = Object.fromEntries(policies(env).map((p) => [p.name, p]));
  assert.deepEqual([byName.approve!.perIp, byName.approve!.perSession, byName.approve!.windowSec], [5, 2, 10]);
  assert.equal(byName.ingest!.perIp, 600);
  assert.equal(byName.share!.windowSec, 60);
});

test("the memory counter counts per key and window", async () => {
  const c = memoryCounter();
  assert.equal(await c.incr("a", 0, 60_000), 1);
  assert.equal(await c.incr("a", 0, 60_000), 2);
  assert.equal(await c.incr("b", 0, 60_000), 1);
  assert.equal(await c.incr("a", 60_000, 60_000), 1);
});

test("the Atlas counter counts atomically in TTL documents", { skip: !process.env.MONGODB_TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(process.env.MONGODB_TEST_URI, `mend_rl_${Date.now()}`);
  try {
    const c = mongoCounter(db);
    const counts = await Promise.all(Array.from({ length: 5 }, () => c.incr("approve:ip:1.2.3.4", 120_000, 60_000)));
    assert.deepEqual([...counts].sort(), [1, 2, 3, 4, 5]);
    const doc = await db.collection(PRODUCT.rateLimits).findOne({});
    assert.equal((doc?.expiresAt as Date).getTime(), 180_000);
    const ttl = (await db.collection(PRODUCT.rateLimits).indexes()).find((i) => i.key.expiresAt === 1);
    assert.equal(ttl?.expireAfterSeconds, 0);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
