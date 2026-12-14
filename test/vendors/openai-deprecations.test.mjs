import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allChanges, changeFor } from "../../src/vendors/registry.ts";
import { parseAutocuaOutput } from "../../src/investigate/autocua.ts";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";
import {
  openaiAudioDeprecation,
  openaiDeprecationRecords,
  openaiGpt4o41Retirement,
} from "../../src/vendors/records/openai-deprecations.ts";

const FIXTURE_URL = new URL("./fixtures/openai-deprecations.json", import.meta.url);

test("registers OpenAI deprecation records in the vendor registry on import", () => {
  for (const record of openaiDeprecationRecords) {
    assert.equal(changeFor(record.id), record);
    assert.ok(allChanges().includes(record));
  }
});

test("records verified GPT-4o and GPT-4.1 shutdown dates and replacements", () => {
  assert.equal(openaiGpt4o41Retirement.vendor, "OpenAI");
  assert.equal(openaiGpt4o41Retirement.announcedAt, "2026-10-14");
  assert.equal(openaiGpt4o41Retirement.effectiveAt, "2027-01-14");
  assert.equal(openaiGpt4o41Retirement.changelogUrl, "https://developers.openai.com/api/docs/deprecations");

  const byFrom = new Map(openaiGpt4o41Retirement.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.get("model:gpt-4o")?.to, "model:gpt-6-luna");
  assert.equal(byFrom.get("model:gpt-4o-mini")?.to, "model:gpt-6-luna");
  assert.equal(byFrom.get("model:gpt-4.1")?.to, "model:gpt-6-luna");
  assert.equal(byFrom.get("model:gpt-4.1-mini")?.to, "model:gpt-6-luna");
});

test("records verified Whisper and /v1/audio/translations shutdown", () => {
  assert.equal(openaiAudioDeprecation.announcedAt, "2026-08-26");
  assert.equal(openaiAudioDeprecation.effectiveAt, "2027-02-26");
  const byFrom = new Map(openaiAudioDeprecation.replacements.map((r) => [r.from, r]));
  assert.equal(byFrom.get("model:whisper-1")?.to, "model:gpt-transcribe");
  assert.equal(byFrom.get("model:gpt-4o-transcribe")?.to, "model:gpt-transcribe");
  assert.equal(byFrom.get("POST /v1/audio/translations")?.to, "POST /v1/realtime/translations");
  assert.equal(byFrom.get("POST /v1/audio/translations")?.kind, "move");
});

test("recorded autocua fixture parses cleanly and cites the deprecations URL", () => {
  const rawText = readFileSync(FIXTURE_URL, "utf8");
  const raw = AutocuaRawResultSchema.parse(JSON.parse(rawText));
  assert.equal(raw.ok, true);
  const investigation = parseAutocuaOutput(rawText, openaiGpt4o41Retirement.changelogUrl);
  assert.equal(investigation.sourceUrl, "https://developers.openai.com/api/docs/deprecations");
  assert.match(investigation.answer, /gpt-6-luna/);
  assert.match(investigation.answer, /\/v1\/realtime\/translations/);
  assert.ok(investigation.quote.length > 0);
});
