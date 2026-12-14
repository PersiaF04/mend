import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { InvestigationError } from "../../src/investigate/autocua.ts";
import { BUDGET_LADDER, DEFAULT_BUDGET, classifyFailure, decide, isFixtureEligible, resolveFixture } from "../../src/investigate/fallback-policy.ts";

test("budget ladder orders attempt -> fixture -> error with default budget", () => {
  assert.deepEqual(BUDGET_LADDER, ["attempt", "fixture", "error"]);
  assert.equal(DEFAULT_BUDGET.allowFixture, true);
  assert.equal(DEFAULT_BUDGET.attemptTimeoutMs, 120_000);
});

test("decide returns live result on attempt stage when outcome succeeds", () => {
  const result = { answer: "use parent.subscription_details.subscription", sourceUrl: "https://docs.stripe.com/changelog/basil" };
  const decision = decide(result, "stripe-basil");
  assert.equal(decision.action, "use-result");
  assert.equal(decision.stage, "attempt");
  assert.deepEqual(decision.result, result);
});

test("decide falls back to task fixture on timeout, nonzero exit, and unparseable JSON", () => {
  const eligible = [
    [new InvestigationError("timeout", "timed out"), "timeout"],
    [Object.assign(new Error("killed"), { killed: true }), "timeout"],
    [new InvestigationError("exit", "exit 2"), "nonzero-exit"],
    [Object.assign(new Error("failed"), { code: 1 }), "nonzero-exit"],
    [new InvestigationError("parse", "bad json"), "unparseable-json"],
    [new SyntaxError("Unexpected token"), "unparseable-json"],
  ];
  for (const [err, expectedKind] of eligible) {
    const decision = decide(err, "stripe-basil");
    assert.equal(decision.action, "use-fixture");
    assert.equal(decision.stage, "fixture");
    assert.equal(decision.failure, expectedKind);
    assert.ok(decision.fixtureUrl.pathname.endsWith("/stripe-basil.json"));
  }
});

test("decide rejects ineligible failures, unknown tasks, and disabled fallback", () => {
  const spawnErr = Object.assign(new Error("no bin"), { code: "ENOENT" });
  assert.equal(isFixtureEligible(classifyFailure(spawnErr)), false);
  const onSpawn = decide(spawnErr, "stripe-basil");
  assert.equal(onSpawn.action, "fail");
  assert.equal(onSpawn.stage, "error");
  assert.equal(onSpawn.reason, "ineligible-failure");

  const onUnknown = decide(new InvestigationError("timeout", "timed out"), "unknown-task");
  assert.equal(onUnknown.action, "fail");
  assert.equal(onUnknown.reason, "no-fixture");

  const onDisabled = decide(new InvestigationError("timeout", "timed out"), "stripe-basil", { budget: { allowFixture: false } });
  assert.equal(onDisabled.action, "fail");
  assert.equal(onDisabled.reason, "fallback-disabled");
});

test("resolveFixture resolves known task fixtures on disk and supports overrides", () => {
  for (const id of ["stripe-basil", "hubspot-pipelines-v1"]) {
    const url = resolveFixture(id);
    assert.ok(url && existsSync(url), `fixture missing for ${id}`);
  }
  assert.equal(resolveFixture("nonexistent"), undefined);
  const custom = resolveFixture("custom-task", { fixtures: { "custom-task": "custom.json" } });
  assert.ok(custom?.pathname.endsWith("/custom.json"));
});
