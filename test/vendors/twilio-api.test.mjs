import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { twilioWhatsAppLegacyTemplates } from "../../src/vendors/records/twilio-api.ts";
import { parseAutocuaOutput } from "../../src/investigate/autocua.ts";

const FIXTURE_URL = new URL("./fixtures/twilio-api.json", import.meta.url);

test("registers twilio-whatsapp-legacy-templates-deprecation on import", () => {
  const registered = changeFor("twilio-whatsapp-legacy-templates-deprecation");
  assert.equal(registered, twilioWhatsAppLegacyTemplates);
  assert.ok(allChanges().includes(twilioWhatsAppLegacyTemplates));
});

test("records verified Twilio changelog URL, dates, and platforms", () => {
  assert.equal(twilioWhatsAppLegacyTemplates.vendor, "Twilio");
  assert.equal(twilioWhatsAppLegacyTemplates.announcedAt, "2025-03-28");
  assert.equal(twilioWhatsAppLegacyTemplates.effectiveAt, "2025-04-22");
  assert.ok(twilioWhatsAppLegacyTemplates.announcedAt < twilioWhatsAppLegacyTemplates.effectiveAt);
  assert.equal(
    twilioWhatsAppLegacyTemplates.changelogUrl,
    "https://www.twilio.com/en-us/changelog/legacy-whatsapp-",
  );
  assert.deepEqual(twilioWhatsAppLegacyTemplates.platforms, ["n8n", "make", "zapier"]);
});

test("maps legacy WhatsApp Body and MediaUrl parameters to ContentSid with guards", () => {
  const byFrom = new Map(twilioWhatsAppLegacyTemplates.replacements.map((r) => [r.from, r]));
  const body = byFrom.get("Messages.Body");
  const media = byFrom.get("Messages.MediaUrl");

  assert.equal(body?.to, "Messages.ContentSid");
  assert.equal(body?.kind, "move");
  assert.match(body?.guard ?? "", /ContentVariables.*63016/);

  assert.equal(media?.to, "Messages.ContentSid");
  assert.equal(media?.kind, "move");
  assert.match(media?.guard ?? "", /MediaUrl/);
});

test("recorded autocua fixture parses cleanly and matches the record changelog URL", () => {
  const raw = readFileSync(FIXTURE_URL, "utf8");
  const parsed = JSON.parse(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.taskId, twilioWhatsAppLegacyTemplates.id);

  const investigation = parseAutocuaOutput(raw);
  assert.equal(investigation.sourceUrl, twilioWhatsAppLegacyTemplates.changelogUrl);
  assert.match(investigation.answer, /ContentSid/);
  assert.match(investigation.answer, /63016/);
  assert.match(investigation.quote, /Content Template Builder/);
});
