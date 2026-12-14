import { registerChange } from "../registry.ts";
import type { FieldReplacement, VendorChangeRecord } from "../types.ts";

const replacements: FieldReplacement[] = [
  {
    from: "POST /api/mail.send.json",
    to: "POST /v3/mail/send",
    kind: "move",
    guard: "Send JSON with Authorization: Bearer <API_KEY> and at most 1,000 recipients per request",
  },
  {
    from: "to",
    to: "personalizations[].to[].email",
    kind: "move",
    guard: "Chunk recipient batches to <= 1,000 total recipients per request (reduced from 10,000 on v2)",
  },
  {
    from: "from",
    to: "from.email",
    kind: "type-change",
    guard: "Send { email, name? } object instead of form-encoded string",
  },
  {
    from: "text",
    to: "content[].value",
    kind: "move",
    guard: "content[].type === 'text/plain'",
  },
  {
    from: "html",
    to: "content[].value",
    kind: "move",
    guard: "content[].type === 'text/html'",
  },
  {
    from: "x-smtpapi",
    to: "personalizations[]",
    kind: "move",
    guard: "Move send_at, substitutions, and custom_args into top-level JSON or personalizations[]",
  },
  {
    from: "api_user",
    to: null,
    kind: "remove",
    guard: "Use Authorization: Bearer <API_KEY>; Basic Auth and query credentials are rejected",
  },
];

/**
 * Twilio SendGrid reduced Web API v2 Mail Send (/api/mail.send.json) from
 * 10,000 to 1,000 recipients per request on 2025-07-09 (announced 2025-06-02)
 * to align with v3 Mail Send (/v3/mail/send), and directs v2 integrations to
 * migrate to the JSON v3 Mail Send endpoint with Bearer API key auth.
 */
export const sendgridV2MailSendToV3: VendorChangeRecord = {
  id: "sendgrid-v2-mail-send-to-v3",
  vendor: "SendGrid",
  title: "SendGrid caps Web API v2 mail.send at 1,000 recipients and directs migration to v3 /v3/mail/send",
  announcedAt: "2025-06-02",
  effectiveAt: "2025-07-09",
  changelogUrl: "https://www.twilio.com/en-us/changelog/updates-to-sendgrid-v2-api-mail-send-endpoint",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(sendgridV2MailSendToV3);
