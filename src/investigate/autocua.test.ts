import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  STRIPE_BASIL_TASK,
  STRIPE_CHANGELOG_URL,
  crawlWithAutocua,
  parseAutocuaOutput,
} from "./autocua.ts";

const FIXTURE_PATH = new URL("../../test/investigate/fixtures/stripe-basil.json", import.meta.url);

test("parseAutocuaOutput parses the Stripe Basil fixture into a valid Investigation", () => {
  const result = parseAutocuaOutput(readFileSync(FIXTURE_PATH, "utf8"), STRIPE_CHANGELOG_URL);
  assert.match(result.answer, /invoice\.parent\.subscription_details\.subscription/);
  assert.match(result.answer, /invoice\.parent\.type/);
  assert.equal(result.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.match(result.quote, /subscription field from the Invoice object/);
});

test("parseAutocuaOutput rejects failed, malformed, or empty output", () => {
  assert.throws(() => parseAutocuaOutput(""), /empty stdout/);
  assert.throws(() => parseAutocuaOutput("not json"), /not valid JSON/);
  const failed = JSON.stringify({
    ok: false,
    answer: null,
    url_visited: [],
    steps: 1,
    duration_s: 1.2,
    error: "timed out after 120 s",
  });
  assert.throws(() => parseAutocuaOutput(failed), /timed out after 120 s/);
});

test("crawlWithAutocua shells out with JSON flags and respects AUTOCUA_BIN", async () => {
  const raw = readFileSync(FIXTURE_PATH, "utf8");
  const calls: Array<{ file: string; args: string[] }> = [];
  const prev = process.env.AUTOCUA_BIN;
  process.env.AUTOCUA_BIN = "/custom/bin/autocua";
  try {
    const result = await crawlWithAutocua(
      { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL },
      {
        maxSteps: 15,
        runner: async (file, args) => {
          calls.push({ file, args });
          return { stdout: raw, stderr: "" };
        },
      },
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.file, "/custom/bin/autocua");
    assert.deepEqual(calls[0]?.args, [
      "crawl", "--task", STRIPE_BASIL_TASK, "--url", STRIPE_CHANGELOG_URL, "--json", "--max-steps", "15",
    ]);
    assert.equal(result.sourceUrl, "https://docs.stripe.com/changelog/basil");
  } finally {
    if (prev === undefined) delete process.env.AUTOCUA_BIN;
    else process.env.AUTOCUA_BIN = prev;
  }
});
