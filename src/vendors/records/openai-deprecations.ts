import type { VendorChangeRecord } from "../types.ts";
import { registerChange } from "../registry.ts";

/** OpenAI GPT-4o and GPT-4.1 model retirement (announced 2026-10-14, shutdown 2027-01-14). */
export const openaiGpt4o41Retirement: VendorChangeRecord = {
  id: "openai-gpt4o-gpt41-retirement",
  vendor: "OpenAI",
  title: "OpenAI GPT-4o and GPT-4.1 model shutdown (migrate to gpt-6-luna)",
  announcedAt: "2026-10-14",
  effectiveAt: "2027-01-14",
  changelogUrl: "https://developers.openai.com/api/docs/deprecations",
  replacements: [
    {
      from: "model:gpt-4o",
      to: "model:gpt-6-luna",
      kind: "rename",
      guard: "Also covers gpt-4o-2024-08-06, gpt-4o-2024-11-20, and fine-tunes; verify supported params",
    },
    {
      from: "model:gpt-4o-mini",
      to: "model:gpt-6-luna",
      kind: "rename",
      guard: "Also covers gpt-4o-mini-2024-07-18 and fine-tunes; verify supported params",
    },
    {
      from: "model:gpt-4.1",
      to: "model:gpt-6-luna",
      kind: "rename",
      guard: "Also covers gpt-4.1-2025-04-14 and fine-tunes; verify supported params",
    },
    {
      from: "model:gpt-4.1-mini",
      to: "model:gpt-6-luna",
      kind: "rename",
      guard: "Also covers gpt-4.1-mini-2025-04-14 and fine-tunes; verify supported params",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

/** OpenAI Whisper / 4o transcription models and /v1/audio/translations shutdown (2027-02-26). */
export const openaiAudioDeprecation: VendorChangeRecord = {
  id: "openai-audio-translations-deprecation",
  vendor: "OpenAI",
  title: "OpenAI Whisper, gpt-4o-transcribe, and /v1/audio/translations shutdown",
  announcedAt: "2026-08-26",
  effectiveAt: "2027-02-26",
  changelogUrl: "https://developers.openai.com/api/docs/deprecations",
  replacements: [
    {
      from: "model:whisper-1",
      to: "model:gpt-transcribe",
      kind: "rename",
      guard: "Use gpt-transcribe for batch or gpt-live-transcribe for streaming audio",
    },
    {
      from: "model:gpt-4o-transcribe",
      to: "model:gpt-transcribe",
      kind: "rename",
      guard: "Also covers gpt-4o-mini-transcribe and gpt-4o-transcribe-diarize",
    },
    {
      from: "POST /v1/audio/translations",
      to: "POST /v1/realtime/translations",
      kind: "move",
      guard: "Migrate multipart translation requests to the Realtime translations endpoint",
    },
  ],
  platforms: ["n8n", "make", "zapier"],
};

export const openaiDeprecationRecords: readonly VendorChangeRecord[] = [
  openaiGpt4o41Retirement,
  openaiAudioDeprecation,
];

for (const record of openaiDeprecationRecords) {
  registerChange(record);
}
