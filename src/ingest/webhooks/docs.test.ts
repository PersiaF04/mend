import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../../../docs/integrations/", import.meta.url);
const doc = (f: string) => readFileSync(new URL(f, dir), "utf8");
const HEADERS = ["x-mend-signature", "x-mend-timestamp", "x-mend-nonce"];

test("every recipe names its route, the three signing headers and its secret", () => {
  for (const [file, platform, secret] of [["make.md", "make", "MAKE_WEBHOOK_SECRET"], ["zapier.md", "zapier", "ZAPIER_WEBHOOK_SECRET"]] as const) {
    const text = doc(file);
    assert.ok(text.includes(`/api/ingest/${platform}`), `${file} names its route`);
    for (const h of HEADERS) assert.ok(text.includes(h), `${file} sends ${h}`);
    assert.ok(text.includes(secret), `${file} names ${secret}`);
  }
  const n8n = doc("n8n.md");
  for (const s of ["N8N_WEBHOOK_SECRET", "x-mend-webhook-secret", "/api/ingest/n8n"]) assert.ok(n8n.includes(s), `n8n.md mentions ${s}`);
});

test("the overview lists every route, header and secret, and its links resolve", () => {
  const readme = doc("README.md");
  for (const s of [...HEADERS, "/api/ingest/n8n", "/api/ingest/make", "/api/ingest/zapier", "N8N_WEBHOOK_SECRET", "MAKE_WEBHOOK_SECRET", "ZAPIER_WEBHOOK_SECRET"]) assert.ok(readme.includes(s), `README mentions ${s}`);
  for (const f of ["README.md", "n8n.md", "make.md", "zapier.md"]) {
    // n8n-error-trigger.json lands separately (#419) and has its own shape test.
    for (const [, link] of doc(f).matchAll(/\]\(([\w.-]+\.(?:md|json))\)/g)) assert.ok(existsSync(new URL(link!, dir)) || link === "n8n-error-trigger.json", `${f} links ${link}`);
  }
});

test("the Zapier code signs `ts.nonce.body` and posts the same body it signed", () => {
  const code = doc("zapier.md").match(/```js\n([\s\S]*?)```/)![1]!;
  assert.match(code, /createHmac\('sha256', inputData\.secret\)\.update\(`\$\{ts\}\.\$\{nonce\}\.\$\{body\}`\)/);
  assert.match(code, /fetch\(inputData\.url, \{[^}]*method: 'POST'[\s\S]*\bbody \}\)/);
});
