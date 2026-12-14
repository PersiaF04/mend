import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseAutocuaOutput, STRIPE_CHANGELOG_URL } from "../../src/investigate/autocua.ts";
import {
  DEFAULT_REPLAY_DELAY_MS,
  loadRecordedRun,
  recordedTaskIds,
  replay,
} from "../../src/investigate/replay.ts";
import { InvestigationSchema } from "../../src/core/types.ts";
import { AutocuaRawResultSchema } from "../../src/investigate/types.ts";

const FIXTURE_URL = new URL("../../fixtures/investigate/demo-stripe-basil-run.json", import.meta.url);

test("demo-stripe-basil-run fixture matches autocua raw and emitted Investigation shapes", () => {
  const text = readFileSync(FIXTURE_URL, "utf8");
  const json = JSON.parse(text);
  const raw = AutocuaRawResultSchema.parse(json);
  assert.equal(raw.ok, true);
  assert.ok(raw.steps > 0);
  assert.ok(raw.duration_s > 0);
  assert.deepEqual(raw.url_visited, [
    "https://docs.stripe.com/changelog",
    "https://docs.stripe.com/changelog/basil",
  ]);

  const parsed = parseAutocuaOutput(text, STRIPE_CHANGELOG_URL);
  assert.deepEqual(InvestigationSchema.parse(parsed), parsed, "storable as a core Investigation (#158)");
  assert.equal(parsed.via, "autocua");
  assert.match(parsed.answer, /invoice\.parent\.subscription_details\.subscription/);
  assert.match(parsed.answer, /invoice\.parent\.type/);
  assert.equal(parsed.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.match(parsed.quote, /subscription field from the Invoice object/);
});

test("replay serves stripe-basil offline with stage timing stub and step events", async () => {
  assert.ok(recordedTaskIds().includes("stripe-basil"));
  const sleeps = [];
  const steps = [];
  const result = await replay("stripe-basil", {
    sleep: async (ms) => { sleeps.push(ms); },
    onStep: (event) => { steps.push(event); },
  });

  assert.equal(result.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.match(result.answer, /invoice\.parent\.subscription_details\.subscription/);
  assert.equal(sleeps.length, 2);
  assert.equal(sleeps.reduce((a, b) => a + b, 0), DEFAULT_REPLAY_DELAY_MS);
  assert.deepEqual(steps, [
    { step: 1, totalSteps: 2, url: "https://docs.stripe.com/changelog" },
    { step: 2, totalSteps: 2, url: "https://docs.stripe.com/changelog/basil" },
  ]);
});

test("replay supports zero delay and rejects unknown tasks or invalid delayMs", async () => {
  let called = false;
  const result = await replay("stripe-basil", {
    delayMs: 0,
    sleep: async () => { called = true; },
  });
  assert.equal(called, false);
  const { foundAt: _a, ...got } = result;
  const { foundAt: _b, ...want } = loadRecordedRun("stripe-basil").investigation;
  assert.deepEqual(got, want);
  assert.equal(result.via, "recorded", "a replayed run says it is recorded");

  await assert.rejects(() => replay("unknown-task", { delayMs: 0 }), /Unknown recorded investigation task/);
  await assert.rejects(() => replay("stripe-basil", { delayMs: -5 }), /delayMs must be a non-negative/);
});
