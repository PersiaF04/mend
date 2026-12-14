import { test } from "node:test";
import assert from "node:assert/strict";
import { redact, REDACTED, SCOPED } from "./scope.ts";
import { lifecycleProduct } from "./testkit.ts";

test("redact replaces secret-looking keys at any depth and keeps secretLast4", () => {
  const out = redact({ a: 1, secret: { v: 1 }, secretLast4: "abcd", nodes: [{ parameters: { apiKey: "k", url: "u" } }], at: new Date(0) });
  assert.deepEqual(out, { a: 1, secret: REDACTED, secretLast4: "abcd", nodes: [{ parameters: { apiKey: REDACTED, url: "u" } }], at: new Date(0) });
});

test("every scoped collection has a unique name", () => {
  assert.equal(new Set(SCOPED.map((s) => s.name)).size, SCOPED.length);
});

test("GET /api/workspace/export returns only this workspace's data, redacted", { timeout: 120_000 }, async (t) => {
  const p = await lifecycleProduct();
  if (!p) return t.skip("no MONGODB_TEST_URI and no mongod binary");
  try {
    const made = await p.call("POST", "/api/workspaces", { name: "Brightside" }, await p.cookieFor("github:1"));
    const ws = made.json._id as string;
    const sealed = { v: 1, iv: "iv", tag: "tag", data: "ciphertext" };
    await p.db.collection("connections").insertOne({ _id: "c1", workspaceId: ws, clientId: "cl1", platform: "n8n", baseUrl: "https://n8n.example", secret: sealed, secretLast4: "wxyz" } as never);
    await p.db.collection("fixes").insertMany([{ _id: "f1", workspaceId: ws }, { _id: "f2", workspaceId: "ws_other" }] as never);
    await p.db.collection("run_daily").insertOne({ day: new Date(), meta: { workspaceId: ws, workflowId: "w" }, runs: 1, failed: 0 });

    assert.equal((await p.call("GET", "/api/workspace/export")).status, 401);
    const r = await p.call("GET", "/api/workspace/export", undefined, made.cookie);
    assert.equal(r.status, 200);
    assert.equal(r.json.format, "mend.workspace-export/1");
    const c = r.json.collections;
    assert.equal(c.workspaces[0].name, "Brightside");
    assert.equal(c.members[0].userId, "github:1");
    assert.deepEqual([c.connections[0].secret, c.connections[0].secretLast4], [REDACTED, "wxyz"]);
    assert.deepEqual(c.fixes.map((f: { _id: string }) => f._id), ["f1"], "other workspaces are never exported");
    assert.equal(c.run_daily.length, 1);
    assert.deepEqual(c.incidents, [], "missing collections export as empty");
    assert.ok(!JSON.stringify(r.json).includes("ciphertext"));
  } finally {
    await p.close();
  }
});
