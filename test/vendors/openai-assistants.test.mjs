import test from "node:test";
import assert from "node:assert/strict";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { openaiAssistantsShutdown } from "../../src/vendors/records/openai-assistants.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_KINDS = new Set(["rename", "move", "remove", "type-change"]);

test("registers openai-assistants-shutdown in the vendor registry on import", () => {
  const registered = changeFor("openai-assistants-shutdown");
  assert.equal(registered, openaiAssistantsShutdown);
  assert.ok(allChanges().includes(openaiAssistantsShutdown));
});

test("records verified OpenAI Assistants API announcement and shutdown dates", () => {
  assert.equal(openaiAssistantsShutdown.vendor, "OpenAI");
  assert.equal(openaiAssistantsShutdown.announcedAt, "2025-08-26");
  assert.equal(openaiAssistantsShutdown.effectiveAt, "2026-08-26");
  assert.match(openaiAssistantsShutdown.announcedAt, ISO_DATE);
  assert.match(openaiAssistantsShutdown.effectiveAt, ISO_DATE);
  assert.ok(openaiAssistantsShutdown.announcedAt < openaiAssistantsShutdown.effectiveAt);

  const url = new URL(openaiAssistantsShutdown.changelogUrl);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "developers.openai.com");
  assert.equal(url.pathname, "/api/docs/assistants/migration");
});

test("maps Assistants primitives to Responses and Conversations replacements", () => {
  const byFrom = new Map(openaiAssistantsShutdown.replacements.map((r) => [r.from, r]));

  assert.equal(byFrom.get("beta.assistants")?.to, "responses.create");
  assert.equal(byFrom.get("beta.threads")?.to, "conversations");
  assert.equal(byFrom.get("beta.threads.runs")?.to, "responses");
  assert.equal(byFrom.get("beta.threads.runs.steps")?.to, "responses.output");
  assert.equal(byFrom.get("run.thread_id")?.to, "response.conversation");
  assert.equal(byFrom.get("thread.messages")?.to, "conversation.items");
  assert.equal(byFrom.get("headers.OpenAI-Beta")?.to, null);
  assert.equal(byFrom.get("headers.OpenAI-Beta")?.kind, "remove");

  for (const replacement of openaiAssistantsShutdown.replacements) {
    assert.ok(replacement.from.length > 0);
    assert.ok(VALID_KINDS.has(replacement.kind));
    assert.ok(replacement.guard && replacement.guard.length > 0);
  }
});

test("covers all three automation platforms", () => {
  assert.deepEqual(openaiAssistantsShutdown.platforms, ["n8n", "make", "zapier"]);
});
