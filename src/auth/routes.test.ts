import { test } from "node:test";
import assert from "node:assert/strict";
import { startProduct, TEST_URI } from "../product/testkit.ts";

const skip = !TEST_URI && "MONGODB_TEST_URI not set";

test("demo sign-in: cookie, /api/me, read-only, sign out", { skip }, async () => {
  const p = await startProduct();
  try {
    assert.deepEqual((await p.call("GET", "/api/auth/providers")).json, { github: false, demo: true });
    assert.equal((await p.call("GET", "/api/me")).status, 401);
    const signIn = await p.call("POST", "/api/auth/demo");
    assert.equal(signIn.status, 200);
    assert.equal(signIn.json.workspace.slug, "northlight");
    assert.ok(signIn.cookie?.startsWith("mend_session="));
    const seeded = await p.db.collection("workflows").countDocuments({ workspaceId: "ws-northlight" });
    assert.ok(seeded > 0, "a fresh Atlas gets the demo pipeline fixtures (#640)");
    const watch = (await p.call("GET", "/api/watch/summary", undefined, signIn.cookie)).json;
    assert.ok(watch.runsCheckedToday > 0 && watch.seeded, "the demo history is relative to now (#723)");
    assert.ok(Date.now() - Date.parse(watch.lastCheckedAt) <= 300_000);
    assert.ok(watch.recent.every((r: { outputText: string | null; seeded: boolean }) => r.outputText && r.seeded));
    await p.call("POST", "/api/auth/demo"); // idempotent
    assert.equal(await p.db.collection("workflows").countDocuments({ workspaceId: "ws-northlight" }), seeded, "a second sign-in doesn't reseed");
    assert.equal(await p.db.collection("workspaces").countDocuments(), 1);
    const me = await p.call("GET", "/api/me", undefined, signIn.cookie);
    assert.equal(me.json.user.demo, true);
    assert.equal(me.json.role, "engineer");
    assert.deepEqual(me.json.workspaces.map((w: { _id: string }) => w._id), ["ws-northlight"]);
    const out = await p.call("POST", "/api/auth/signout", undefined, signIn.cookie);
    assert.equal(out.cookie, "mend_session=");
  } finally {
    await p.close();
  }
});

test("no session secret is a clear 503; other paths fall through", { skip }, async () => {
  const p = await startProduct({ env: {} });
  try {
    const r = await p.call("POST", "/api/auth/demo");
    assert.equal(r.status, 503);
    assert.equal(r.json.error.code, "auth_not_configured");
    assert.equal((await p.call("GET", "/api/nope")).status, 404, "unknown paths fall through to lane 8");
  } finally {
    await p.close();
  }
});
