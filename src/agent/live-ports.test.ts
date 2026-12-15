import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Db } from "mongodb";
import type { Run } from "../core/types.ts";
import { liveChange, liveWorkflow, renewal } from "../server/vendor.ts";
import { livePorts, reshape } from "./live-ports.ts";
import { stubPorts } from "./ports.ts";

const DEF = { id: "LiveDemo1", ...JSON.parse(readFileSync(new URL("../../fixtures/live-demo/renewal-alerts.n8n.json", import.meta.url), "utf8")) };
const WF = liveWorkflow(DEF);
const CHANGE = liveChange(new Date("2026-12-15T01:00:00Z"));
const RECORD = { id: "ren_1001", name: "Acme Gym", amount: "$1,200.00", due: "2026-12-31" };
const run = (i: number): Run => ({
  _id: `run-n8n-${i}`, workflowId: WF._id, client: WF.client, platform: "n8n", startedAt: new Date(Date.UTC(2026, 11, 14, i)), status: "success",
  steps: [{ node: "Compose alert", input: [renewal(RECORD, "v1")], output: [{ text: "Renewal due: Acme Gym · $1,200.00 · 2026-12-31" }] }],
});

function fakeDb(): Db {
  const docs: Record<string, unknown[]> = { workflows: [WF], vendor_changes: [CHANGE], runs: [run(1), run(2), run(3)], failures: [] };
  const col = (name: string) => ({
    findOne: async (q: { _id?: string }) => (docs[name] ?? []).find((d) => !q._id || (d as { _id: string })._id === q._id) ?? null,
    find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => docs[name] ?? [] }) }) }),
  });
  return { collection: col } as unknown as Db;
}

test("reshape moves a replaced field to its new path and leaves the rest", () => {
  assert.deepEqual(reshape(renewal(RECORD, "v1"), CHANGE), renewal(RECORD, "v2"));
  assert.deepEqual(reshape(renewal(RECORD, "v2"), CHANGE), renewal(RECORD, "v2"), "already v2: unchanged");
});

test("a live change is investigated, fixed on the stored workflow and proved green on reshaped runs", async () => {
  const ports = livePorts(fakeDb(), stubPorts, () => false);
  const inv = await ports.investigate(CHANGE._id, []);
  assert.equal(inv.replacementFieldPath, "renewal.customer.display_name");
  const impact = { _id: "imp-1", changeId: CHANGE._id, workflowId: WF._id } as never;
  const fix = await ports.fix(inv, [], [impact]);
  assert.deepEqual(fix.patches.map((p) => [p.node, p.after]), [["Compose alert", "={{ 'Renewal due: ' + $json.customer.display_name + ' · ' + $json.amount + ' · ' + $json.due }}"]]);
  const proof = await ports.prove(fix);
  assert.equal(proof.verdict, "green");
  assert.equal(proof.passed, 3);

  // The unfixed workflow, replayed the same way, posts "undefined": red.
  const naive = { ...fix, patchedDefinition: DEF };
  assert.equal((await ports.prove(naive)).verdict, "red");
});
