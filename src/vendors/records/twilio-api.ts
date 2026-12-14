import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/**
 * Twilio deprecated the legacy WhatsApp Templates Console Tab and Templates API
 * on 2025-04-01 (announced 2025-03-28), ran brownouts through 2025-04-21, and
 * ended legacy template sends after 2025-04-22. Out-of-session WhatsApp
 * templates sent via `Body` fail with error 63016 and must migrate to Content
 * Template Builder using `ContentSid` and `ContentVariables`.
 */
export const twilioWhatsAppLegacyTemplates: VendorChangeRecord = {
  id: "twilio-whatsapp-legacy-templates-deprecation",
  vendor: "Twilio",
  title: "Twilio deprecates legacy WhatsApp Templates and Body parameter in favor of ContentSid",
  announcedAt: "2025-03-28",
  effectiveAt: "2025-04-22",
  changelogUrl: "https://www.twilio.com/en-us/changelog/legacy-whatsapp-",
  replacements: [
    {
      from: "Messages.Body",
      to: "Messages.ContentSid",
      kind: "move",
      guard:
        "To.startsWith('whatsapp:') outside the 24-hour customer service window; pass placeholders in ContentVariables to avoid error 63016",
    },
    {
      from: "Messages.MediaUrl",
      to: "Messages.ContentSid",
      kind: "move",
      guard:
        "Exclude MediaUrl when sending a WhatsApp content template; reference template media via ContentSid",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(twilioWhatsAppLegacyTemplates);
