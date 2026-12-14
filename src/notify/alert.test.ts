import { test } from "node:test";
import assert from "node:assert/strict";
import type { Failure } from "../core/types.ts";
import { breakAlert } from "./alert.ts";

const failure: Failure = {
  _id: "f-6214", runId: "exec-6214", workflowId: "3uYBw1cQvJGTzd5G", client: "Acme Gym", platform: "n8n", node: "Map invoice to deal",
  kind: "error", message: "Renewal deal has no subscription id (invoice in_demo_0042)", fieldPath: "invoice.subscription", occurredAt: new Date("2026-12-15T20:15:00Z"),
};

test("the demo break reads in plain words, with the platform's error verbatim", () => {
  const a = breakAlert({ failure, workflowName: "Send invoice", link: "https://mend.example.com/break" });
  assert.equal(a.subject, 'Mend: Acme Gym: "Send invoice" broke');
  assert.match(a.text, /on n8n, at the "Map invoice to deal" step, reading invoice\.subscription/);
  assert.match(a.text, /The platform says: Renewal deal has no subscription id \(invoice in_demo_0042\)/);
  assert.match(a.text, /Nothing changes until someone approves it/);
  assert.match(a.text, /See it: https:\/\/mend\.example\.com\/break/);
  const header = a.blocks[0] as { text: { text: string } };
  assert.equal(header.text.text, "Mend: new break detected");
  assert.equal((a.blocks.at(-1) as { type: string }).type, "actions");
});

test("a silent wrong-data catch says so, and falls back to the workflow id", () => {
  const a = breakAlert({ failure: { ...failure, kind: "silent-wrong-data", message: "subscription id is null", platform: "zapier" } });
  assert.equal(a.subject, 'Mend: Acme Gym: "3uYBw1cQvJGTzd5G" reported success but wrote wrong data');
  assert.match(a.text, /on Zapier/);
  assert.equal((a.blocks[0] as { text: { text: string } }).text.text, "Mend: wrong data caught");
  assert.ok(!a.blocks.some((b) => (b as { type: string }).type === "actions"), "no button without a link");
});

test("vendor text can't inject HTML, Slack mentions or non-https links", () => {
  const evil = { ...failure, client: "<b>Acme</b>", message: "<!channel> <script>x</script> `tick`" };
  const a = breakAlert({ failure: evil, link: "javascript:alert(1)" });
  assert.doesNotMatch(a.html, /<script>|<b>Acme/);
  assert.doesNotMatch(JSON.stringify(a.blocks), /<!channel>/);
  assert.doesNotMatch(a.text + a.html, /javascript:/);
  assert.match(JSON.stringify(a.blocks[1]), /&lt;!channel&gt;/);
});

test("a very long platform error is trimmed", () => {
  const a = breakAlert({ failure: { ...failure, message: "x".repeat(1000) } });
  assert.ok(a.text.length < 700);
});
