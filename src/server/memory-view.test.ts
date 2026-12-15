import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../core/db.ts";
import type { MemoryRecord } from "../memory/similar.ts";
import { memoryView } from "./memory-view.ts";

const uri = process.env.MONGODB_TEST_URI;
test("memory view: a proof receipt per match and the incident's documents by memory kind (#707)", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 30_000 }, async () => {
  const { client, db } = await connect(uri, `mend_memview_${Date.now()}`);
  try {
    const at = new Date("2026-12-15T19:00:00Z");
    await db.collection("proofs").insertMany([
      { _id: "proof-first", fixId: "fix-a", workflowId: "w", mode: "offline", runs: [], passed: 50, failed: 0, verdict: "green", createdAt: at },
      { _id: "proof-later", fixId: "fix-a", workflowId: "w", mode: "offline", runs: [], passed: 49, failed: 1, verdict: "red", createdAt: new Date(at.getTime() + 60_000) },
    ] as never[]);
    await db.collection("failures").insertOne({ _id: "failure-1", runId: "run-n8n-1", workflowId: "w", client: "Acme Gym", platform: "n8n", node: "Compose alert", kind: "silent-wrong-data", message: "posted undefined", occurredAt: at, memory: "episodic" } as never);
    await db.collection("vendor_changes").insertOne({ _id: "chg-1", vendor: "v", version: "v2", title: "t", removedFieldPaths: [], changedFieldPaths: [], replacements: [{ from: "renewal.customer_name", to: "renewal.customer.display_name" }], sourceUrl: "https://x.test", publishedAt: at, memory: "semantic" } as never);
    await db.collection("incidents").insertOne({ _id: "chg-1", threadId: "t", proofId: "proof-live", memory: "state", at } as never);
    const memory = { top: [{ fixId: "fix-a", summary: "read customer.display_name", score: 1, fused: 1, label: "", pipelines: [] }, { fixId: "fix-b", summary: "b", score: 0.5, fused: 2, label: "", pipelines: [] }] } as unknown as MemoryRecord;
    const v = await memoryView(db, { failureId: "failure-1", changeId: "chg-1" }, memory);
    assert.deepEqual(v.top[0]!.proof, { proofId: "proof-first", passed: 50, total: 50, label: "50/50", href: "/api/proofs/proof-first" });
    assert.equal(v.top[1]!.proof, null);
    assert.deepEqual(v.kinds.map((k) => [k.kind, k.id]), [["episodic", "failure-1"], ["semantic", "chg-1"], ["procedural", "fix-a"], ["state", "chg-1"]]);
    assert.equal(v.kinds[1]!.detail, "renewal.customer_name → renewal.customer.display_name");
    assert.deepEqual([v.kinds[2]!.proofId, v.kinds[3]!.status], ["proof-first", "awaiting approval"]);
    assert.deepEqual(v.kinds[0]!.runIds, ["run-n8n-1"]);
  } finally {
    await db.dropDatabase().catch(() => {});
    await client.close();
  }
});
