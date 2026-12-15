import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { InvestigationSchema } from "../core/types.ts";
import {
  DEFAULT_TIMEOUT_MS,
  InvestigationError,
  STRIPE_BASIL_TASK,
  STRIPE_CHANGELOG_URL,
  AutoCuaCli,
  crawlWithAutocua,
  parseAutocuaOutput,
  watchWithAutocua,
} from "./autocua.ts";

const FIXTURE_PATH = new URL("../../fixtures/investigate/stripe-basil.json", import.meta.url);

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
      "crawl", "--task", STRIPE_BASIL_TASK, "--url", STRIPE_CHANGELOG_URL, "--json", "--timeout", "120", "--max-steps", "15",
    ]);
    assert.equal(result.sourceUrl, "https://docs.stripe.com/changelog/basil");
  } finally {
    if (prev === undefined) delete process.env.AUTOCUA_BIN;
    else process.env.AUTOCUA_BIN = prev;
  }
});

test("crawlWithAutocua passes custom timeoutMs to CLI and runner", async () => {
  const raw = readFileSync(FIXTURE_PATH, "utf8");
  let seenTimeout: number | undefined;
  let seenArgs: string[] = [];
  await crawlWithAutocua(
    { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL },
    {
      timeoutMs: 45_000,
      runner: async (_file, args, opts) => {
        seenArgs = args;
        seenTimeout = opts?.timeoutMs;
        return { stdout: raw, stderr: "" };
      },
    },
  );
  assert.equal(seenTimeout, 45_000);
  assert.equal(seenArgs[seenArgs.indexOf("--timeout") + 1], "45");
});

test("crawlWithAutocua falls back to fixture on failure for the Stripe demo task, marked recorded and logged (#159)", async () => {
  const demo = { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL };
  const logged: { msg: string; reason: string }[] = [];
  const onFallback = (e: { msg: string; reason: string }) => void logged.push(e);
  const onTimeout = await crawlWithAutocua(demo, {
    runner: async () => {
      throw Object.assign(new Error("killed"), { killed: true });
    },
    onFallback,
  });
  const onBadJson = await crawlWithAutocua(demo, {
    runner: async () => ({ stdout: "garbled", stderr: "" }),
    onFallback,
  });
  assert.match(onTimeout.answer, /invoice\.parent\.subscription_details\.subscription/);
  assert.equal(onBadJson.sourceUrl, "https://docs.stripe.com/changelog/basil");
  assert.equal(onTimeout.via, "recorded", "a recorded answer must say so");
  assert.equal(onBadJson.via, "recorded");
  assert.deepEqual(logged.map((e) => [e.msg, e.reason]), [["autocua fallback", "timeout"], ["autocua fallback", "parse"]]);
});

test("runtime code reads no test/ files, and the screenshot has a hard timeout (#159)", async () => {
  const { readdirSync, readFileSync: read } = await import("node:fs");
  const dir = new URL("./", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
    assert.doesNotMatch(read(new URL(f, dir), "utf8"), /test\/investigate/, f);
  }
  const { SCREENSHOT_EXEC_OPTIONS } = await import("./evidence.ts");
  assert.deepEqual(SCREENSHOT_EXEC_OPTIONS, { timeout: 60_000, killSignal: "SIGKILL", maxBuffer: 10 * 1024 * 1024 });
});

test("crawlWithAutocua surfaces InvestigationError for non-demo tasks", async () => {
  const other = { task: "find invoice.subscription in Acacia", url: STRIPE_CHANGELOG_URL };
  await assert.rejects(
    () => crawlWithAutocua(other, { runner: async () => { throw Object.assign(new Error("killed"), { killed: true }); } }),
    (err: unknown) => err instanceof InvestigationError && err.reason === "timeout",
  );
  await assert.rejects(
    () => crawlWithAutocua(other, { runner: async () => ({ stdout: "not json", stderr: "" }) }),
    (err: unknown) => err instanceof InvestigationError && err.reason === "parse",
  );
  await assert.rejects(
    () => crawlWithAutocua(other, { runner: async () => { throw Object.assign(new Error("permission denied"), { code: "EACCES" }); } }),
    (err: unknown) => err instanceof InvestigationError && err.reason === "spawn",
  );
});

test("a non-Stripe recorded task falls back to its own fixture by the fallback policy (#71)", async () => {
  const hubspot = { task: "find what replaces HubSpot's Pipelines v1 API (sunset)", url: "https://developers.hubspot.com/changelog" };
  const logged: { reason: string }[] = [];
  const found = await crawlWithAutocua(hubspot, {
    runner: async () => { throw Object.assign(new Error("killed"), { killed: true }); },
    onFallback: (e) => void logged.push(e),
  });
  assert.equal(found.via, "recorded");
  assert.equal(found._id, "inv-hubspot-pipelines-v1");
  assert.match(found.answer, /Pipelines API/);
  assert.ok(found.quote.length > 0);
  assert.ok(InvestigationSchema.safeParse(found).success);
  assert.deepEqual(logged.map((e) => e.reason), ["timeout"]);
  // The policy says a missing binary is not a reason to show a recorded answer, except on the demo task.
  await assert.rejects(
    () => crawlWithAutocua(hubspot, { runner: async () => { throw Object.assign(new Error("not found"), { code: "ENOENT" }); }, onFallback: () => {} }),
    (err: unknown) => err instanceof InvestigationError && err.reason === "spawn",
  );
  await assert.rejects(() => crawlWithAutocua(hubspot, { fallbackToFixture: false, runner: async () => ({ stdout: "x", stderr: "" }) }), InvestigationError);
});

test("the Stripe demo task still falls back when the binary is missing (#159)", async () => {
  const demo = { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL };
  const found = await crawlWithAutocua(demo, { runner: async () => { throw Object.assign(new Error("spawn autocua ENOENT"), { code: "ENOENT" }); }, onFallback: () => {} });
  assert.equal(found.via, "recorded");
  assert.equal(found._id, "inv-stripe-basil");
});

test("watchWithAutocua runs visible browser mode with inherited stdio", async () => {
  let seen: { file: string; args: string[]; stdio: string; timeoutMs: number } | undefined;
  const res = await watchWithAutocua(
    { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL },
    {
      bin: "autocua-stage",
      spawnRunner: async (file, args, opts) => {
        seen = { file, args, ...opts };
        return 0;
      },
    },
  );
  assert.equal(res.exitCode, 0);
  assert.equal(seen?.file, "autocua-stage");
  assert.equal(seen?.stdio, "inherit");
  assert.equal(seen?.timeoutMs, DEFAULT_TIMEOUT_MS);
  assert.deepEqual(seen?.args.slice(0, 6), ["crawl", "--watch", "--task", STRIPE_BASIL_TASK, "--url", STRIPE_CHANGELOG_URL]);
});

test("AutoCua output is a storable core Investigation, via the adapter port (#158)", async () => {
  const stdout = readFileSync(FIXTURE_PATH, "utf8");
  const live = parseAutocuaOutput(stdout, { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL });
  assert.deepEqual(InvestigationSchema.parse(live), live);
  assert.equal(live.question, STRIPE_BASIL_TASK);
  assert.equal(live.via, "autocua");
  assert.match(live._id, /^inv-/);

  const cli = new AutoCuaCli({ runner: async () => ({ stdout, stderr: "" }) });
  const inv = await cli.investigate({ question: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL, failureId: "fail-1" });
  assert.equal(inv.failureId, "fail-1");
  assert.equal(InvestigationSchema.parse(inv).sourceUrl, "https://docs.stripe.com/changelog/basil");
});
