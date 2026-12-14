import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, SECRET_ENV, startProduct, TEST_URI } from "../product/testkit.ts";
import { verifyShare } from "./token.ts";

test("share links: create, list and revoke, scoped to the workspace", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ env: { ...SECRET_ENV, MEND_PUBLIC_URL: "https://mend.example/" } });
  try {
    const a = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"))).cookie;
    const b = (await p.call("POST", "/api/workspaces", { name: "Agency B" }, await cookieFor("github:2"))).cookie;
    const acme = (await p.call("POST", "/api/clients", { name: "Acme Gym" }, a)).json;

    assert.equal((await p.call("POST", "/api/share", { kind: "report", id: acme._id, ttl: 10 }, a)).status, 400, "ttl under a minute");
    assert.equal((await p.call("POST", "/api/share", { kind: "report", id: acme._id }, b)).status, 404, "B can't share A's client");
    assert.equal((await p.call("POST", "/api/share", { kind: "proof", id: "proof-nope" }, a)).status, 404);
    assert.equal((await p.call("POST", "/api/share", { kind: "report", id: acme._id })).status, 401);

    const made = await p.call("POST", "/api/share", { kind: "report", id: acme._id, ttl: 3600, month: "2026-12" }, a);
    assert.equal(made.status, 201);
    assert.equal(made.json.url, `https://mend.example/r/${made.json.token}`);
    assert.equal(verifyShare(made.json.token, SECRET_ENV.MEND_SESSION_SECRET), made.json.share._id);
    assert.deepEqual((await p.call("GET", "/api/share", undefined, a)).json.map((s: { _id: string }) => s._id), [made.json.share._id]);
    assert.deepEqual((await p.call("GET", "/api/share", undefined, b)).json, []);

    assert.equal((await p.call("DELETE", `/api/share/${made.json.share._id}`, undefined, b)).status, 404, "B can't revoke A's link");
    assert.equal((await p.call("DELETE", `/api/share/${made.json.share._id}`, undefined, a)).status, 200);
    assert.equal((await p.call("DELETE", `/api/share/${made.json.share._id}`, undefined, a)).status, 404, "already revoked");
    assert.deepEqual((await p.call("GET", "/api/share", undefined, a)).json, []);
  } finally {
    await p.close();
  }
});
