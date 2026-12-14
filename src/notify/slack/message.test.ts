import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approvalBlocks, approvalMessage, type ApprovalMessageInput } from "./message.ts";
import type { Fix } from "../../core/types.ts";

const fix: Fix = {
  _id: "fix-1",
  workflowId: "wf-acme-n8n-send-invoice",
  kind: "structural",
  summary: "Read the subscription from invoice.parent",
  searchText: "stripe invoice.subscription removed basil",
  patches: [
    {
      node: "Lookup member",
      before: "{{$json.subscription}}",
      after: "{{$json.parent.subscription_details.subscription}}",
    },
    {
      node: "Send invoice",
      before: "{{$json.subscription.id}}",
      after: "{{$json.parent.subscription_details.subscription.id}}",
    },
  ],
  createdAt: new Date("2026-12-15T10:00:00Z"),
};

const input: ApprovalMessageInput = {
  failure: {
    client: "Acme Gym",
    platform: "n8n",
    node: "Lookup member",
    message: "Cannot read properties of undefined (reading 'subscription')",
  },
  fix,
  proof: { passed: 50, failed: 0 },
  reach: { workflows: 7, clients: 3, platforms: 3 },
};

interface SlackButton {
  type: string;
  action_id?: string;
  value?: string;
  style?: string;
  text?: { text?: string };
}

function actionsBlock(blocks: unknown[]): SlackButton[] {
  const block = (blocks as { type?: string; elements?: SlackButton[] }[]).find((b) => b.type === "actions");
  assert.ok(block, "an actions block exists");
  return block.elements ?? [];
}

test("the actions block carries Approve and Reject buttons", () => {
  const buttons = actionsBlock(approvalBlocks(input));
  const approve = buttons.find((b) => b.action_id === "mend_approve");
  const reject = buttons.find((b) => b.action_id === "mend_reject");
  assert.ok(approve, "a mend_approve button exists");
  assert.ok(reject, "a mend_reject button exists");
  assert.equal(approve.value, fix._id);
  assert.equal(reject.value, fix._id);
  assert.equal(approve.text?.text, "Approve");
  assert.equal(reject.text?.text, "Reject");
  assert.equal(approve.style, "primary");
  assert.equal(reject.style, "danger");
});

test("every patch's node, before and after appear in the blocks", () => {
  const serialized = JSON.stringify(approvalBlocks(input));
  for (const patch of fix.patches) {
    assert.ok(serialized.includes(patch.node), `node ${patch.node} appears`);
    assert.ok(serialized.includes(patch.before), `before ${patch.before} appears`);
    assert.ok(serialized.includes(patch.after), `after ${patch.after} appears`);
  }
  assert.ok(serialized.includes(`\`${fix.patches[0]!.before}\` → \`${fix.patches[0]!.after}\``), "patches render as code spans");
});

test("the failure and the proof read in plain words", () => {
  const serialized = JSON.stringify(approvalBlocks(input));
  assert.ok(serialized.includes("Mend: a vendor change will break a client workflow"));
  assert.ok(serialized.includes("Acme Gym"));
  assert.ok(serialized.includes("Cannot read properties of undefined (reading 'subscription')"));
  assert.ok(serialized.includes("50/50 replayed runs pass"));
});

test("the reach line names workflows, clients and platforms", () => {
  const serialized = JSON.stringify(approvalBlocks(input));
  assert.ok(serialized.includes("7 workflows · 3 clients · 3 platforms"));
});

test("approvalMessage pairs a one-line fallback text with the blocks", () => {
  const message = approvalMessage(input);
  assert.equal(message.text, "Mend: a vendor change will break a client workflow — approve or reject");
  assert.deepEqual(message.blocks, approvalBlocks(input));
});

test("the app manifest is valid JSON with interactivity and chat:write on", () => {
  const manifest = JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.display_information.name, "Mend");
  assert.equal(manifest.settings.interactivity.is_enabled, true);
  assert.ok(manifest.oauth_config.scopes.bot.includes("chat:write"));
});
