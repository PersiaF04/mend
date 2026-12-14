import type { FieldReplacement, VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

const replacements: FieldReplacement[] = [
  {
    from: "beta.assistants",
    to: "responses.create",
    kind: "move",
    guard: "Pass model, instructions, and tools inline on each Responses request",
  },
  {
    from: "beta.threads",
    to: "conversations",
    kind: "move",
    guard: "Replace server-side thread messages with Conversation items (conv_*)",
  },
  {
    from: "beta.threads.runs",
    to: "responses",
    kind: "move",
    guard: "Send input items with a conversation id and manage tool call loops explicitly",
  },
  {
    from: "beta.threads.runs.steps",
    to: "responses.output",
    kind: "move",
    guard: "Read typed output items (messages, tool calls, outputs) directly from the Response",
  },
  {
    from: "run.assistant_id",
    to: "response.model",
    kind: "remove",
    guard: "Replace assistant_id with explicit model, instructions, and tools parameters",
  },
  {
    from: "run.thread_id",
    to: "response.conversation",
    kind: "rename",
    guard: "Pass a Conversation id (conv_*) or previous_response_id for multi-turn state",
  },
  {
    from: "thread.messages",
    to: "conversation.items",
    kind: "rename",
    guard: "Convert stored message history into ordered Conversation items",
  },
  {
    from: "headers.OpenAI-Beta",
    to: null,
    kind: "remove",
    guard: "Drop the OpenAI-Beta: assistants=v2 header when calling /v1/responses and /v1/conversations",
  },
];

/** OpenAI Assistants API sunset record (announced 2025-08-26, shut down 2026-08-26). */
export const openaiAssistantsShutdown: VendorChangeRecord = {
  id: "openai-assistants-shutdown",
  vendor: "OpenAI",
  title: "OpenAI Assistants API shutdown (migrate to Responses API)",
  announcedAt: "2025-08-26",
  effectiveAt: "2026-08-26",
  changelogUrl: "https://developers.openai.com/api/docs/assistants/migration",
  replacements,
  platforms: ["n8n", "make", "zapier"],
};

registerChange(openaiAssistantsShutdown);
