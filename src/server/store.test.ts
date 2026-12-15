import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connect } from "../core/db.ts";
import { BASIL } from "../core/fixtures-runs.ts";
import { DEMO_WORKSPACE_ID } from "../product/demo.ts";
import { mongoStore, resolveChange } from "./store.ts";

test("resolveChange fills a partial body from the known change", () => {
  assert.deepEqual(resolveChange({ _id: BASIL._id }), BASIL);
  // The id the storyline and phone page ship resolves to lane 0's Basil change, the one `npm run seed` writes (#162).
  assert.deepEqual(resolveChange({ _id: "chg-stripe-basil" }), { ...BASIL, _id: "chg-stripe-basil" });
  assert.equal(resolveChange({ _id: "chg-stripe-basil" }).sourceUrl, JSON.parse(readFileSync(new URL("../../fixtures/vendorChanges.json", import.meta.url), "utf8"))[0].sourceUrl);
  assert.deepEqual(resolveChange({ vendor: "stripe", version: BASIL.version }).removedFieldPaths, ["invoice.subscription"]);
  assert.equal(resolveChange({ _id: BASIL._id, title: "Basil (rehearsal)" }).title, "Basil (rehearsal)");
  assert.throws(() => resolveChange({ vendor: "stripe" }), { name: "ZodError" });
});

// Runs against Atlas Local in CI (services: mongo). Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("mongoStore ships, re-ships and filters impacts", { skip: !uri && "MONGODB_TEST_URI not set" }, async () => {
  const { client, db } = await connect(uri, `mend_store_${Date.now()}`);
  try {
    const store = mongoStore(db);
    await store.ping();
    assert.deepEqual(await store.shipChange({ _id: BASIL._id }), { id: BASIL._id });
    await store.shipChange({ _id: BASIL._id }); // idempotent for rehearsals
    await db.collection("vendor_changes").deleteMany({});
    await db.collection("vendor_changes").insertOne({ ...BASIL, _id: "change-stripe-basil" } as never);
    await store.shipChange({ _id: BASIL._id }); // the same version seeded under another id
    assert.equal(await db.collection("vendor_changes").countDocuments(), 1);
    await db.collection("impacts").insertMany([{ changeId: BASIL._id }, { changeId: "other" }] as never[]);
    assert.equal((await store.impacts({ changeId: BASIL._id })).length, 1);
    assert.equal((await store.impacts()).length, 2);
    assert.equal(await store.failure("nope"), null);
    // #291: a session reads only its workspace; the demo also owns unstamped documents.
    await db.collection("workflows").insertMany([{ _id: "wf-a", workspaceId: "ws-a" }, { _id: "wf-b", workspaceId: "ws-b" }] as never[]);
    await db.collection("failures").insertOne({ _id: "f-b", workspaceId: "ws-b" } as never);
    await db.collection("proofs").insertOne({ _id: "p-b", workspaceId: "ws-b" } as never);
    assert.deepEqual((await store.workflows("ws-a")).map((w) => (w as { _id: string })._id), ["wf-a"]);
    assert.equal(await store.failure("f-b", "ws-a"), null);
    assert.equal(await store.proof("p-b", "ws-a"), null);
    assert.ok(await store.proof("p-b", "ws-b"));
    // #924: a proposed fix wins over the remembered one; scoped, and without the embedding.
    await db.collection("fixes").insertOne({ _id: "fx-b", workspaceId: "ws-b", summary: "kept", embedding: [1] } as never);
    await db.collection("proposed_fixes").insertOne({ _id: "fx-p", workspaceId: "ws-b", summary: "pending" } as never);
    assert.equal(await store.fix!("fx-b", "ws-a"), null);
    assert.deepEqual(await store.fix!("fx-b", "ws-b"), { _id: "fx-b", workspaceId: "ws-b", summary: "kept" });
    assert.equal(((await store.fix!("fx-p", "ws-b")) as { summary: string }).summary, "pending");
    assert.equal((await store.impacts({ ws: "ws-a" })).length, 0);
    assert.equal((await store.impacts({ changeId: BASIL._id, ws: DEMO_WORKSPACE_ID })).length, 1);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
