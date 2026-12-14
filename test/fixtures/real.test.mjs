import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fromN8n } from "../../src/ingest/workflow.ts";

const DIR = fileURLToPath(new URL("../../fixtures/real/", import.meta.url));

const EXPECTED = {
  "stripe-invoice-renewal-sync.json": {
    types: ["n8n-nodes-base.stripeTrigger", "n8n-nodes-base.set", "n8n-nodes-base.hubspot"],
    hasBasilField: true,
  },
  "stripe-payment-receipt-slack.json": {
    types: ["n8n-nodes-base.stripeTrigger", "n8n-nodes-base.slack"],
    hasBasilField: false,
  },
  "hubspot-deal-slack-alert.json": {
    types: ["n8n-nodes-base.hubspotTrigger", "n8n-nodes-base.if", "n8n-nodes-base.slack"],
    hasBasilField: false,
  },
  "shopify-order-google-sheets.json": {
    types: ["n8n-nodes-base.shopifyTrigger", "n8n-nodes-base.set", "n8n-nodes-base.googleSheets"],
    hasBasilField: false,
  },
};

test("fixtures/real contains 3-5 anonymised n8n workflows documented in LICENSES.md", () => {
  const jsonFiles = readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();
  assert.ok(jsonFiles.length >= 3 && jsonFiles.length <= 5, `expected 3-5 fixtures, got ${jsonFiles.length}`);
  assert.deepEqual(jsonFiles, Object.keys(EXPECTED).sort());
  const licenses = readFileSync(join(DIR, "LICENSES.md"), "utf8");
  for (const file of jsonFiles) {
    assert.ok(licenses.includes(file), `LICENSES.md missing ${file}`);
  }
});

test("each real n8n fixture parses, has expected node types, and matches Basil field expectations", () => {
  for (const [file, spec] of Object.entries(EXPECTED)) {
    const raw = readFileSync(join(DIR, file), "utf8");
    assert.doesNotMatch(raw, /\b(?:sk_live_|sk_test_|xoxb-|ghp_|Bearer\s+[A-Za-z0-9])/);
    const def = JSON.parse(raw);
    assert.equal(typeof def.id, "string");
    assert.equal(typeof def.name, "string");
    assert.deepEqual(def.nodes.map((n) => n.type), spec.types);
    assert.equal(typeof def.connections, "object");
    const wf = fromN8n(def, "Fixture Client");
    assert.ok(wf.fieldPaths.length > 0, `${file} should extract vendor field paths`);
    assert.equal(wf.fieldPaths.includes("invoice.subscription"), spec.hasBasilField, `${file}: ${wf.fieldPaths}`);
  }
});
