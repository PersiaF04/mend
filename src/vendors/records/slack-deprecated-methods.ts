import { registerChange } from "../registry.ts";
import type { VendorChangeRecord } from "../types.ts";

/**
 * Slack retired `files.upload` (blocked for newly created apps 2024-05-16;
 * sunset 2025-11-12, extended from 2025-03-11) in favour of the sequenced
 * external upload Web API methods (`files.getUploadURLExternal` followed by
 * `files.completeUploadExternal`).
 */
export const slackFilesUploadDeprecation: VendorChangeRecord = {
  id: "slack-files-upload-deprecation",
  vendor: "Slack",
  title: "Retire files.upload for files.getUploadURLExternal and files.completeUploadExternal",
  announcedAt: "2024-04-09",
  effectiveAt: "2025-11-12",
  changelogUrl: "https://api.slack.com/changelog/2024-04-a-better-way-to-upload-files-is-here-to-stay",
  replacements: [
    {
      from: "files.upload",
      to: "files.getUploadURLExternal",
      kind: "move",
      guard: "Step 1 of 2: request an upload URL and POST file bytes, then finalize with files.completeUploadExternal",
    },
    {
      from: "files.upload (finalize)",
      to: "files.completeUploadExternal",
      kind: "move",
      guard: "Step 2 of 2: call after uploading file bytes to the URL returned by files.getUploadURLExternal",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(slackFilesUploadDeprecation);
