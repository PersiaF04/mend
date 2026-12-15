import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Collection } from "mongodb";
import { assertShapeOnly, isShapeOnly, shapeOnly } from "./shape.ts";
import { failureQuery, type Embedder } from "./similar.ts";
import { rememberFix } from "./remember.ts";
import { generateFixtures } from "../core/fixtures-runs.ts";
import type { Fix } from "../core/types.ts";
import { stubPorts } from "../agent/ports.ts";
import { proposeFix } from "../server/proofs.ts";
import { pastFixes } from "../demo/seed.ts";
import { generateFix } from "../fix/generate.ts";
import { liveChange, liveWorkflow, VENDOR } from "../server/vendor.ts";

const PAYLOAD = ["Acme Gym", "Northwind Dental", "1,200.00", "480.00", "jo@acme.com", "2026-12-31"];
const leaks = (text: string) => PAYLOAD.filter((v) => text.includes(v));

// The silent-break message ingestRunReport writes for the live n8n workflow (#637), quoting the run's output.
const liveMessage = (text: string) =>
  `The run succeeded but posted a missing value: text = ${JSON.stringify(text)} (renewal.customer_name is gone from the vendor's data)`;

test("payload values become placeholders; vendor, field paths, symptom and error class stay", () => {
  const raw = `${liveMessage("Renewal due: Northwind Dental · $480.00 · 2027-01-07")} contact = "jo@acme.com" billed £1,200.00`;
  const shaped = shapeOnly(raw);
  assert.deepEqual(leaks(shaped), []);
  assert.match(shaped, /text = "Renewal due: <customer> · <amount> · <date>"/);
  assert.match(shaped, /contact = "<email>" billed <amount>/);
  assert.match(shaped, /renewal\.customer_name is gone/);
  assert.equal(shapeOnly(shaped), shaped, "idempotent");
});

test("the symptom survives: a leaked undefined stays in the shape", () => {
  assert.equal(shapeOnly(liveMessage("Renewal due: undefined · $1,200.00 · 2026-12-31")), liveMessage("Renewal due: undefined · <amount> · <date>"));
  assert.throws(() => assertShapeOnly(liveMessage("Acme Gym")), /payload values/);
});

test("the seeded fixes and stub ports already embed shape only", async () => {
  const texts = [
    ...generateFixtures().fixes.map((f) => f.searchText),
    ...pastFixes().map((f) => f.searchText),
    proposeFix("wf-x", "structural").searchText,
    (await stubPorts.fix({ _id: "inv-1" } as never, [], [])).searchText,
  ];
  for (const t of texts) assert.ok(isShapeOnly(t), t);
  assert.match(texts[0]!, /2025-03-31\.basil invoice\.subscription/, "versions and field paths are shape, not data");
});

test("live n8n path (#637): the customer_name fix's searchText carries no payload value", async () => {
  const def = JSON.parse(readFileSync(new URL("../../fixtures/live-demo/renewal-alerts.n8n.json", import.meta.url), "utf8"));
  const workflow = liveWorkflow({ id: "n8n-1", ...def });
  const message = liveMessage("Renewal due: Acme Gym · $1,200.00 · 2026-12-31");
  const fix = await generateFix({ workflow, change: liveChange(), kind: "structural", failure: { _id: "failure-n8n-1", message } }, { claude: null, cache: new Map() });
  assert.deepEqual(leaks(fix.searchText), []);
  assert.ok(isShapeOnly(fix.searchText));
  for (const s of [VENDOR, "renewal.customer_name", "renewal.customer.display_name", "missing value"]) assert.ok(fix.searchText.includes(s), s);
  // similar()'s query text: what Atlas Search and Voyage see for the same failure.
  const query = failureQuery({ message, fieldPath: "renewal.customer_name", vendor: VENDOR });
  assert.deepEqual(leaks(query), []);
  assert.match(query, /<customer> · <amount> · <date>.*renewal\.customer_name mend-demo-vendor$/);
});

test("rememberFix embeds and stores only the shape", async () => {
  const embedded: string[] = [];
  let inserted: Fix | undefined;
  const embedder: Embedder = { embed: async (t) => (embedded.push(...t), t.map(() => [1])) };
  const fixes = { insertOne: async (d: Fix) => void (inserted = d), aggregate: () => ({ toArray: async () => [{}] }) } as unknown as Collection<Fix>;
  const searchText = `${liveMessage("Acme Gym · $1,200.00")} ${VENDOR}`;
  await rememberFix({ _id: "fix-1", workflowId: "wf-1", kind: "structural", summary: "s", searchText, patches: [], createdAt: new Date() }, { fixes, embedder });
  assert.deepEqual(embedded.map(leaks), [[]]);
  assert.equal(inserted?.searchText, embedded[0]);
  assert.match(inserted!.searchText, /"<customer> · <amount>"/);
});
