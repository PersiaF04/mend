import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIENTS } from "../core/fixtures.ts";
import { ClientSchema, ConnectionViewSchema } from "../core/types.ts";
import { demoClients } from "./seed.ts";
import { cookieFor, SECRET_ENV, startProduct, TEST_URI } from "./testkit.ts";

test("the demo workspace owns every fixture client", () => {
  const list = demoClients(new Date());
  assert.deepEqual(list.map((c) => c.name), [...CLIENTS]);
  for (const c of list) assert.equal(ClientSchema.parse(c).workspaceId, "ws-northlight");
});

test("demo sign-in seeds Northlight's clients, connections and workflows, idempotently", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct();
  try {
    await p.db.collection("workflows").insertMany([
      { _id: "wf-acme-n8n-send-invoice", client: "Acme Gym" },
      { _id: "wf-elsewhere", client: "Someone Else", workspaceId: "ws-x" },
    ] as never[]);
    const demo = (await p.call("POST", "/api/auth/demo")).cookie;
    await p.call("POST", "/api/auth/demo");
    const clients = (await p.call("GET", "/api/clients", undefined, demo)).json;
    assert.deepEqual(clients.map((c: { name: string }) => c.name), ["Acme Gym", "Bloom Dental", "Kite SaaS"]);
    const conns = (await p.call("GET", "/api/connections", undefined, demo)).json;
    assert.equal(conns.length, 9, "3 clients × n8n, Make, Zapier");
    for (const c of conns) assert.equal("secret" in ConnectionViewSchema.parse(c), false);
    assert.equal((await p.db.collection("workflows").findOne({ _id: "wf-acme-n8n-send-invoice" as never }))?.workspaceId, "ws-northlight");
    assert.equal((await p.db.collection("workflows").findOne({ _id: "wf-elsewhere" as never }))?.workspaceId, "ws-x");
    assert.ok((await p.db.collection("run_daily").countDocuments({ "meta.workspaceId": "ws-northlight" })) > 0, "90-day history seeded");

    // The demo user reads and can't change anything here.
    assert.equal((await p.call("POST", "/api/clients", { name: "Nope" }, demo)).json.error.code, "demo_read_only");
    assert.equal((await p.call("POST", `/api/connections/${conns[0]._id}/test`, undefined, demo)).status, 403);
    assert.equal((await p.call("GET", "/api/clients", undefined, await cookieFor("github:9", "ws-northlight"))).status, 403, "others can't read it");
  } finally {
    await p.close();
  }
});

test("without an encryption key, demo sign-in still works (no connections)", { skip: !TEST_URI && "MONGODB_TEST_URI not set" }, async () => {
  const p = await startProduct({ env: { MEND_SESSION_SECRET: SECRET_ENV.MEND_SESSION_SECRET, MEND_ENCRYPTION_KEY: "bad" } });
  try {
    const demo = await p.call("POST", "/api/auth/demo");
    assert.equal(demo.status, 200);
    assert.equal((await p.call("GET", "/api/clients", undefined, demo.cookie)).json.length, 3);
    assert.equal((await p.call("GET", "/api/connections", undefined, demo.cookie)).json.length, 0);
  } finally {
    await p.close();
  }
});
