import { registerChange } from "../registry.ts";
import type { VendorChangeRecord } from "../types.ts";

/**
 * Slack retired the antecedent Web API methods (`channels.*`, `groups.*`,
 * `im.*`, `mpim.*`) in favour of the unified Conversations API, including
 * calls made with legacy custom-integration bots and legacy tester tokens.
 */
export const slackLegacyChange: VendorChangeRecord = {
  id: "slack-legacy-methods-retirement",
  vendor: "Slack",
  title: "Retire legacy channels.*, groups.*, im.*, and mpim.* methods for Conversations API",
  announcedAt: "2020-01-07",
  effectiveAt: "2021-02-24",
  changelogUrl: "https://api.slack.com/changelog/2020-01-deprecating-antecedents-to-the-conversations-api",
  replacements: [
    {
      from: "channels.list",
      to: "conversations.list",
      kind: "rename",
      guard: "types=public_channel",
    },
    {
      from: "channels.history",
      to: "conversations.history",
      kind: "rename",
    },
    {
      from: "channels.info",
      to: "conversations.info",
      kind: "rename",
    },
    {
      from: "groups.list",
      to: "conversations.list",
      kind: "rename",
      guard: "types=private_channel",
    },
    {
      from: "groups.history",
      to: "conversations.history",
      kind: "rename",
    },
    {
      from: "im.open",
      to: "conversations.open",
      kind: "rename",
    },
    {
      from: "im.history",
      to: "conversations.history",
      kind: "rename",
    },
    {
      from: "mpim.list",
      to: "conversations.list",
      kind: "rename",
      guard: "types=mpim",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

registerChange(slackLegacyChange);
