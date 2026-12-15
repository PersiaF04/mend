/**
 * The Slack approval message (lane 5, #39): a Block Kit `blocks` array that
 * shows, in plain words, which client workflow a vendor change broke, the
 * before/after of each patch, the replay proof, and the blast radius — with
 * Approve and Reject buttons whose `value` carries the fix id back to the
 * interactions endpoint.
 *
 * Nothing here sends anything: `approvalMessage` returns the payload a caller
 * posts to Slack (`chat.postMessage`) or a webhook.
 */
import type { Fix } from "../../core/types.ts";

const HEADLINE = "Mend: a vendor change will break a client workflow";

export interface ApprovalMessageInput {
  /** The failure that kicked this off: who, where, and the platform's error. */
  failure: { client: string; platform: string; node: string; message: string };
  fix: Fix;
  /** Replay proof counts (from a `Proof`: `passed`/`failed` runs). */
  proof: { passed: number; failed: number; _id?: string };
  /** Blast radius: how much the same vendor change touches overall. */
  reach: { workflows: number; clients: number; platforms: number };
}

/** The Block Kit `blocks` for one approval request. */
export function approvalBlocks(input: ApprovalMessageInput): unknown[] {
  const { failure, fix, proof, reach } = input;
  const total = proof.passed + proof.failed;
  return [
    {
      type: "header",
      text: { type: "plain_text", text: HEADLINE, emoji: true },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text:
          `*${failure.client}* — a workflow on *${failure.platform}* broke at the ` +
          `*${failure.node}* step. The platform says: \`${failure.message}\``,
      },
    },
    ...fix.patches.map((patch) => ({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${patch.node}*\n\`${patch.before}\` → \`${patch.after}\``,
      },
    })),
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Fix:* ${fix.summary}\n*Result:* ${proof.passed}/${total} replayed runs pass`,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `${reach.workflows} workflows · ${reach.clients} clients · ${reach.platforms} platforms`,
        },
      ],
    },
    {
      type: "actions",
      // The interactions endpoint reads the proof back from here (block_actions carry no callback_id).
      ...(proof._id && { block_id: proof._id }),
      elements: [
        {
          type: "button",
          action_id: "mend_approve",
          value: fix._id,
          style: "primary",
          text: { type: "plain_text", text: "Approve" },
        },
        {
          type: "button",
          action_id: "mend_reject",
          value: fix._id,
          style: "danger",
          text: { type: "plain_text", text: "Reject" },
        },
      ],
    },
  ];
}

/** The full message payload: `text` is the notification fallback line. */
export function approvalMessage(input: ApprovalMessageInput): { text: string; blocks: unknown[] } {
  return { text: `${HEADLINE} — approve or reject`, blocks: approvalBlocks(input) };
}
