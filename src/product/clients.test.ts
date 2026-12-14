import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieFor, startProduct, TEST_URI } from "./testkit.ts";

test("clients CRUD is role-checked and never crosses workspaces", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    const a = (await p.call("POST", "/api/workspaces", { name: "Agency A" }, await cookieFor("github:1"))).cookie;
    const b = (await p.call("POST", "/api/workspaces", { name: "Agency B" }, await cookieFor("github:2"))).cookie;
    assert.equal((await p.call("POST", "/api/clients", { name: "Acme Gym", reportEmail: "nope" }, a)).status, 400);
    const acme = (await p.call("POST", "/api/clients", { name: "Acme Gym", reportEmail: "ops@acme.example" }, a)).json;
    await p.call("POST", "/api/clients", { name: "Beta Bakery" }, b);

    assert.deepEqual((await p.call("GET", "/api/clients", undefined, a)).json.map((c: { name: string }) => c.name), ["Acme Gym"]);
    assert.equal((await p.call("GET", `/api/clients/${acme._id}`, undefined, b)).status, 404, "B can't read A's client");
    assert.equal((await p.call("PATCH", `/api/clients/${acme._id}`, { name: "Stolen" }, b)).status, 404);
    assert.equal((await p.call("DELETE", `/api/clients/${acme._id}`, undefined, b)).status, 404);

    assert.equal((await p.call("PATCH", `/api/clients/${acme._id}`, {}, a)).status, 400);
    assert.equal((await p.call("PATCH", `/api/clients/${acme._id}`, { name: "Acme Gyms" }, a)).json.name, "Acme Gyms");
    assert.equal((await p.call("GET", "/api/clients", undefined, await cookieFor("demo", "ws-northlight"))).status, 403, "not a member yet");
    assert.equal((await p.call("DELETE", `/api/clients/${acme._id}`, undefined, a)).status, 200);
    assert.equal(await p.db.collection("clients").countDocuments(), 1);
  } finally {
    await p.close();
  }
});
