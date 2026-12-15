import { test } from "node:test";
import assert from "node:assert/strict";
import type { VendorChange } from "../core/types.ts";
import { evalN8n } from "../proof/n8n.ts";
import { generateFix, type ClaudePort } from "./generate.ts";

const change = { _id: "chg-basil", vendor: "stripe", version: "2025-03-31.basil", title: "invoice.subscription removed",
  replacements: [{ from: "invoice.subscription", to: "invoice.parent.subscription_details.subscription" }] } as VendorChange;
const read = "={{ $json.body.data.object.subscription }}";
const workflow = { _id: "wf-acme", name: "Acme Gym invoice to renewal deal",
  definition: { nodes: [{ name: "Map invoice to deal", parameters: { assignments: { assignments: [{ name: "subscriptionId", value: read }] } } }] } };
const target = "={{ $json.body.data.object.parent?.type === 'subscription_details' ? $json.body.data.object.parent.subscription_details.subscription : null }}";
const body = (parent: unknown) => ({ body: { data: { object: { id: "in_1", parent } } } });

test("structural rule patch matches the live demo expression on every invoice kind", async () => {
  const fix = await generateFix({ workflow, change, kind: "structural" }, { claude: null, cache: new Map() });
  const after = fix.patches[0]!.after;
  for (const parent of [{ type: "subscription_details", subscription_details: { subscription: "sub_1" } }, null, { type: "quote_details", quote_details: {} }]) {
    assert.deepEqual(evalN8n(after, body(parent)), evalN8n(target, body(parent)));
  }
  assert.equal(fix.patches[0]!.node, "Map invoice to deal");
  assert.match(fix.summary, /one-off invoices\) get null/);
});

test("naive fix is a rename, cites prior fixes, and is cached per workflow and change", async () => {
  const cache = new Map();
  const priorFixes = [{ _id: "fix-old-1", workflowId: "wf-bloom" }, { _id: "fix-old-2", workflowId: "wf-zen" }];
  const a = await generateFix({ workflow, change, kind: "naive", priorFixes }, { claude: null, cache });
  assert.equal(a.patches[0]!.after, "={{ $json.body.data.object.parent.subscription_details.subscription }}");
  assert.match(a.summary, /Same fix as 2 past breaks \(fix-old-1 in wf-bloom, fix-old-2 in wf-zen\)/);
  assert.equal(await generateFix({ workflow, change, kind: "naive" }, { claude: null, cache }), a);
});

const fakeClaude = (json: unknown, calls: unknown[] = [], opts: unknown[] = []): ClaudePort => ({ beta: { messages: { create: async (b, o) => {
  calls.push(b);
  opts.push(o);
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(json) }] };
} } } });

test("Claude's structural patch is used when it applies cleanly", async () => {
  const calls: Record<string, unknown>[] = [];
  const opts: unknown[] = [];
  const patches = [{ node: "Map invoice to deal", before: read, after: target }];
  const fix = await generateFix({ workflow, change, kind: "structural" }, { claude: fakeClaude({ summary: "Check the parent type first.", patches }, calls, opts), cache: new Map() });
  assert.equal(calls[0]!.model, "claude-opus-5-5");
  assert.deepEqual(opts[0], { timeout: 60_000, maxRetries: 1 }, "bounded, not the SDK's 10-minute default (#160)");
  assert.equal(fix.summary, "Check the parent type first.");
  const def = fix.patchedDefinition as typeof workflow.definition;
  assert.equal(def.nodes[0]!.parameters.assignments.assignments[0]!.value, target);
});

test("falls back to the rule patch when Claude's patch does not match the workflow", async () => {
  const bad = { summary: "x", patches: [{ node: "Nope", before: "y", after: "z" }] };
  const fix = await generateFix({ workflow, change, kind: "structural" }, { claude: fakeClaude(bad), cache: new Map() });
  assert.match(fix.patches[0]!.after, /parent\?\.type === 'subscription_details'/);
});

const ptr = "/nodes/0/parameters/assignments/assignments/0/value";
const run = (id: string, parent: unknown) => ({ _id: id, workflowId: "wf-acme", client: "acme-gym", platform: "n8n" as const, startedAt: new Date(0), status: "success" as const,
  steps: [{ node: "Webhook", input: null, output: [{ json: body(parent) }] }] });
const runs = [run("run-sub", { type: "subscription_details", subscription_details: { subscription: "sub_1" } }), run("run-oneoff", null)];

test("draft mode (#437): the same signature, a scoped JSON Patch from draftFix, proven on the runs", async () => {
  const calls: Record<string, unknown>[] = [];
  const naive = "={{ $json.body.data.object.parent.subscription_details.subscription }}";
  let n = 0;
  const claude: ClaudePort = { beta: { messages: { create: async (b) => {
    calls.push(b);
    const value = n++ ? target : naive; // red first, then green
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ summary: "Check the parent type first.", patch: [{ op: "replace", path: ptr, value }] }) }] };
  } } } };
  const fix = await generateFix({ workflow, change, kind: "structural", runs }, { claude, cache: new Map(), draft: true });
  assert.equal(calls.length, 2, "the red candidate was retried");
  assert.ok(calls[0]!.system, "draftFix's system prompt, not the free-form ask");
  assert.deepEqual(fix.patches, [{ node: "Map invoice to deal", before: read, after: target }]);
  assert.equal(fix.summary, "Check the parent type first.");
});

test("draft mode falls back to the rule patch once the retries run out", async () => {
  const calls: unknown[] = [];
  const fix = await generateFix({ workflow, change, kind: "structural", runs }, { claude: fakeClaude({ summary: "Rename it.", patch: [{ op: "replace", path: "/nodes/9/x", value: "y" }] }, calls), cache: new Map(), draft: true });
  assert.equal(calls.length, 3, "one ask and 2 retries");
  assert.match(fix.patches[0]!.after, /parent\?\.type === 'subscription_details'/);
  assert.match(fix.summary, /one-off invoices\) get null/);
});

test("draft mode is off by default, so the stage keeps its single ask", async () => {
  const calls: Record<string, unknown>[] = [];
  await generateFix({ workflow, change, kind: "structural" }, { claude: fakeClaude({ summary: "x", patches: [] }, calls), cache: new Map() });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.system, undefined);
});
