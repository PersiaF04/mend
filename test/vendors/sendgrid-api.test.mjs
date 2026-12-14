import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { sendgridV2MailSendToV3 } from "../../src/vendors/records/sendgrid-api.ts";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";

const FIXTURE_URL = new URL("./fixtures/sendgrid-api.json", import.meta.url);

test("importing sendgrid-api registers the SendGrid v2->v3 record", () => {
  assert.equal(changeFor("sendgrid-v2-mail-send-to-v3"), sendgridV2MailSendToV3);
  assert.ok(allChanges().includes(sendgridV2MailSendToV3));
});

test("record carries verified Twilio SendGrid changelog dates and URL", () => {
  assert.equal(sendgridV2MailSendToV3.vendor, "SendGrid");
  assert.equal(sendgridV2MailSendToV3.announcedAt, "2025-06-02");
  assert.equal(sendgridV2MailSendToV3.effectiveAt, "2025-07-09");
  assert.ok(sendgridV2MailSendToV3.announcedAt < sendgridV2MailSendToV3.effectiveAt);
  assert.equal(
    sendgridV2MailSendToV3.changelogUrl,
    "https://www.twilio.com/en-us/changelog/updates-to-sendgrid-v2-api-mail-send-endpoint",
  );
  assert.deepEqual(sendgridV2MailSendToV3.platforms, ["n8n", "make", "zapier"]);
});

test("replacements map v2 mail.send fields and auth to v3 equivalents", () => {
  const byFrom = new Map(sendgridV2MailSendToV3.replacements.map((r) => [r.from, r]));

  assert.equal(byFrom.get("POST /api/mail.send.json")?.to, "POST /v3/mail/send");
  assert.equal(byFrom.get("to")?.to, "personalizations[].to[].email");
  assert.equal(byFrom.get("from")?.kind, "type-change");
  assert.equal(byFrom.get("text")?.to, "content[].value");
  assert.equal(byFrom.get("html")?.to, "content[].value");
  assert.equal(byFrom.get("x-smtpapi")?.to, "personalizations[]");
  assert.deepEqual(byFrom.get("api_user"), {
    from: "api_user",
    to: null,
    kind: "remove",
    guard: "Use Authorization: Bearer <API_KEY>; Basic Auth and query credentials are rejected",
  });
});

test("recorded fixture conforms to AutocuaRawResultSchema and cites changelog", () => {
  const raw = JSON.parse(readFileSync(FIXTURE_URL, "utf8"));
  const parsed = AutocuaRawResultSchema.parse(raw);

  assert.equal(parsed.ok, true);
  assert.ok(parsed.answer?.includes("/v3/mail/send"));
  assert.ok(parsed.url_visited.includes(sendgridV2MailSendToV3.changelogUrl));
});
