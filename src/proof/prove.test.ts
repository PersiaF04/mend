import { test } from "node:test";
import assert from "node:assert/strict";
import type { Run, VendorChange } from "../core/types.ts";
import { rewriteDefinition } from "../fix/rewrite.ts";
import { extractMapping, prove, recordedInput, storeProof } from "./prove.ts";

const change = { _id: "chg-basil", vendor: "stripe", version: "2025-03-31.basil",
  replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }] } as VendorChange;
// The live demo workflow's shape: webhook -> Set "Map invoice to deal" (Set v3.4 assignments).
const original = { nodes: [
  { name: "Webhook", parameters: { path: "mend-demo-acme-invoice", httpMethod: "POST" } },
  { name: "Map invoice to deal", parameters: { assignments: { assignments: [
    { id: "a", name: "invoiceId", value: "={{ $json.body.data.object.id }}", type: "string" },
    { id: "b", name: "subscriptionId", value: "={{ $json.body.data.object.subscription }}", type: "string" },
  ] } } },
] };
// 50 Basil-shaped invoice.paid runs: 41 subscription renewals, 9 one-off invoices (parent null).
const runs: Run[] = Array.from({ length: 50 }, (_, i) => {
  const parent = i % 50 < 41 ? { type: "subscription_details", subscription_details: { subscription: `sub_${i}` } } : null;
  const item = [{ json: { headers: {}, body: { type: "invoice.paid", data: { object: { id: `in_${i}`, parent } } } } }];
  return { _id: `run-${i}`, workflowId: "wf-acme", client: "Acme Gym", platform: "n8n", startedAt: new Date(), status: "error",
    steps: [{ node: "Webhook", input: null, output: item }, { node: "Map invoice to deal", input: item, output: null }] };
});
const fixOf = (kind: "naive" | "structural") => {
  const { definition, patches } = rewriteDefinition(original, change, kind);
  return { _id: `fix-${kind}`, workflowId: "wf-acme", patches, patchedDefinition: definition };
};

test("extracts the Set node mapping and the item it received", () => {
  const { node, mapping } = extractMapping(original);
  assert.equal(node, "Map invoice to deal");
  assert.deepEqual(Object.keys(mapping), ["invoiceId", "subscriptionId"]);
  assert.equal((recordedInput(runs[0]!, node).input as { body: { type: string } }).body.type, "invoice.paid");
});

test("naive rename: 41 green, 9 red on one-off invoices", () => {
  const proof = prove({ fix: fixOf("naive"), original, change, runs });
  assert.deepEqual([proof.passed, proof.failed, proof.verdict], [41, 9, "red"]);
  const red = proof.runs.filter((r) => !r.passed);
  assert.ok(red.every((r) => Number(r.runId.split("-")[1]) >= 41));
  assert.match(red[0]!.checks[0]!.detail!, /Cannot read properties of null/);
});

test("structural fix: 50/50 green, with the business check named on each run", () => {
  const proof = prove({ fix: fixOf("structural"), original, change, runs });
  assert.deepEqual([proof.passed, proof.failed, proof.verdict], [50, 0, "green"]);
  assert.equal(proof.runs[0]!.checks[0]!.name, "subscriptionId is set when body.data.object.parent.type is subscription_details");
});

test("the unpatched workflow writes null ids silently: caught by the check", () => {
  const proof = prove({ fix: { _id: "none", workflowId: "wf-acme", patches: [{ node: "Map invoice to deal", before: "", after: "" }] }, original, change, runs });
  assert.deepEqual([proof.passed, proof.failed], [9, 41]);
  assert.match(proof.runs[0]!.checks[0]!.detail!, /subscriptionId is null although/);
});

test("storeProof writes to proofs", async () => {
  const written: unknown[] = [];
  const db = { collection: () => ({ insertOne: async (d: unknown) => written.push(d) }) } as never;
  const proof = prove({ fix: fixOf("structural"), original, change, runs: runs.slice(0, 2) });
  await storeProof(db, proof);
  assert.equal(written[0], proof);
});

test("#487: a second field concatenating the removed read is caught after a partial fix", () => {
  const withKey = structuredClone(original);
  const assigns = (withKey.nodes[1]!.parameters as { assignments: { assignments: object[] } }).assignments.assignments;
  assigns.push({ id: "c", name: "renewalKey", value: "={{ 'renew-' + $json.body.data.object.subscription }}", type: "string" });
  const partial = structuredClone(withKey);
  (partial.nodes[1]!.parameters as { assignments: { assignments: { value: string }[] } }).assignments.assignments[1]!.value =
    "={{ $json.body.data.object.parent?.subscription_details?.subscription }}";
  const fix = { _id: "partial", workflowId: "wf-acme", patches: [{ node: "Map invoice to deal", before: "", after: "" }], patchedDefinition: partial };
  const proof = prove({ fix, original: withKey, change, runs });
  assert.deepEqual([proof.passed, proof.failed, proof.verdict], [9, 41, "red"]);
  const failed = proof.runs[0]!.checks.find((c) => !c.passed)!;
  assert.equal(failed.name, "renewalKey is set when body.data.object.parent.type is subscription_details");
  assert.match(failed.detail!, /renewalKey is "renew-undefined"/);
});
