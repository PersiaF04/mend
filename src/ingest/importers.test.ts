import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { connect, collections } from "../core/db.ts";
import { WorkflowSchema, type Workflow } from "../core/types.ts";
import { loadRecordedWorkflows, upsertWorkflows } from "./importers.ts";

const FIXTURES = fileURLToPath(new URL("../../fixtures", import.meta.url));

test("recorded Make and Zapier exports import with the Basil field and seeded ids' shape", async () => {
  const wfs = await loadRecordedWorkflows(FIXTURES);
  assert.deepEqual(wfs.map((w) => `${w.platform}:${w.externalId}`), ["make:110534", "make:569300", "zapier:155762", "zapier:464969", "zapier:729125"]);
  for (const wf of wfs) {
    WorkflowSchema.parse(wf);
    assert.deepEqual(wf.fieldPaths, ["invoice.amount_paid", "invoice.id", "invoice.subscription"], wf._id);
    const map = wf.nodes.find((n) => n.name === "Map fields")!;
    assert.deepEqual([map.vendor, map.fieldPaths.includes("invoice.subscription")], ["stripe", true]);
    assert.ok(wf.definition);
  }
});

const uri = process.env.MONGODB_TEST_URI;
test("upsert keeps a seeded workflow's _id and adds the definition", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_import_${Date.now()}`);
  try {
    const seeded: Workflow = {
      _id: "wf-acme-make-renewal-reminder", platform: "make", externalId: "110534", client: "Acme Gym",
      name: "Renewal reminder", version: 2, vendors: ["stripe"], fieldPaths: [], nodes: [],
    };
    await collections(db).workflows.insertOne(seeded);
    const [make] = await loadRecordedWorkflows(FIXTURES);
    await upsertWorkflows(db, [make!, make!]);
    const all = await collections(db).workflows.find().toArray();
    assert.equal(all.length, 1);
    assert.equal(all[0]!._id, "wf-acme-make-renewal-reminder");
    assert.equal(all[0]!.version, 2);
    assert.ok(all[0]!.definition);
    assert.ok(all[0]!.fieldPaths.includes("invoice.subscription"));
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});

test("#291: an import that knows its workspace never enriches another workspace's workflow", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const { client, db } = await connect(uri, `mend_import_ws_${Date.now()}`);
  try {
    const [make] = await loadRecordedWorkflows(FIXTURES);
    await collections(db).workflows.insertOne((({ definition: _d, ...rest }) => ({ ...rest, _id: "wf-other-agency", workspaceId: "ws-a" }))(make!));
    await upsertWorkflows(db, [{ ...make!, workspaceId: "ws-b" }]);
    const other = await collections(db).workflows.findOne({ _id: "wf-other-agency" });
    assert.ok(!other?.definition, "ws-a's workflow is untouched");
    assert.equal(await collections(db).workflows.countDocuments({ workspaceId: "ws-b" }), 1);
  } finally {
    await db.dropDatabase();
    await client.close();
  }
});
