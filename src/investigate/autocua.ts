import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import type { AutoCuaAdapter } from "../adapters/types.ts";
import { InvestigationSchema, type Investigation } from "../core/types.ts";
import { decide, resolveFixture } from "./fallback-policy.ts";
import { INVESTIGATION_TASKS, parseRecordedInvestigation, type AutoCuaFixture } from "./tasks.ts";
import { AutocuaRawResultSchema, type AutocuaInvestigation } from "./types.ts";

const execFileAsync = promisify(nodeExecFile);
const STRIPE_FIXTURE_URL = new URL("../../fixtures/investigate/stripe-basil.json", import.meta.url);

export const DEFAULT_TIMEOUT_MS = 120_000;
export const STRIPE_BASIL_TASK =
  "find what replaced invoice.subscription in Stripe's Basil changelog";
export const STRIPE_CHANGELOG_URL = "https://docs.stripe.com/changelog";

export type InvestigationErrorReason = "timeout" | "exit" | "parse" | "spawn";

export class InvestigationError extends Error {
  readonly reason: InvestigationErrorReason;
  constructor(reason: InvestigationErrorReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InvestigationError";
    this.reason = reason;
  }
}

export interface CrawlInput {
  task: string;
  url: string;
}

export type ExecRunner = (
  file: string,
  args: string[],
  options?: { timeoutMs?: number },
) => Promise<{ stdout: string; stderr: string }>;

export type SpawnRunner = (
  file: string,
  args: string[],
  options: { stdio: "inherit"; timeoutMs: number },
) => Promise<number>;

export interface CrawlOptions {
  bin?: string;
  provider?: string;
  model?: string;
  maxSteps?: number;
  timeoutMs?: number;
  fallbackToFixture?: boolean;
  runner?: ExecRunner;
  /** Told when a failed live run falls back to the recorded answer; default: one JSON line on stderr. */
  onFallback?: (event: { msg: "autocua fallback"; reason: InvestigationErrorReason; error: string }) => void;
}

const stderrFallback: NonNullable<CrawlOptions["onFallback"]> = (event) =>
  process.stderr.write(JSON.stringify({ time: new Date().toISOString(), level: "warn", ...event }) + "\n");

export interface WatchOptions extends Omit<CrawlOptions, "runner" | "fallbackToFixture"> {
  spawnRunner?: SpawnRunner;
}

export function resolveAutocuaBin(bin?: string): string {
  return bin || process.env.AUTOCUA_BIN || "autocua";
}

function timeoutSeconds(timeoutMs: number): string {
  return String(Math.max(1, Math.ceil(timeoutMs / 1000)));
}

export function buildCrawlArgs(input: CrawlInput, options: CrawlOptions = {}): string[] {
  const args = ["crawl", "--task", input.task, "--url", input.url, "--json"];
  if (options.timeoutMs !== undefined) args.push("--timeout", timeoutSeconds(options.timeoutMs));
  if (options.provider) args.push("--provider", options.provider);
  if (options.model) args.push("--model", options.model);
  if (options.maxSteps !== undefined) args.push("--max-steps", String(options.maxSteps));
  return args;
}

export function buildWatchArgs(input: CrawlInput, options: WatchOptions = {}): string[] {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const args = ["crawl", "--watch", "--task", input.task, "--url", input.url, "--timeout", timeoutSeconds(timeoutMs)];
  if (options.provider) args.push("--provider", options.provider);
  if (options.model) args.push("--model", options.model);
  if (options.maxSteps !== undefined) args.push("--max-steps", String(options.maxSteps));
  return args;
}

export function isStripeBasilDemoTask(input: CrawlInput): boolean {
  const task = input.task.toLowerCase();
  return (
    task.includes("invoice.subscription") &&
    task.includes("basil") &&
    input.url.toLowerCase().includes("docs.stripe.com/changelog")
  );
}

export function loadStripeBasilFixture(): AutocuaInvestigation {
  const input = { task: STRIPE_BASIL_TASK, url: STRIPE_CHANGELOG_URL };
  return parseAutocuaOutput(readFileSync(STRIPE_FIXTURE_URL, "utf8"), input, { via: "recorded", id: "inv-stripe-basil" });
}

/** The recorded task this crawl is (#71): the Stripe Basil demo by its loose match, else an exact task and seed host. */
export function taskIdFor(input: CrawlInput): string | undefined {
  if (isStripeBasilDemoTask(input)) return "stripe-basil";
  const host = (u: string) => { try { return new URL(u).host; } catch { return ""; } };
  return INVESTIGATION_TASKS.find((t) => t.task.toLowerCase() === input.task.trim().toLowerCase() && host(t.seedUrl) === host(input.url))?.id;
}

/** A recorded answer, in either fixture contract: `crawl --json` stdout or result.json. */
function loadFixture(url: URL, input: CrawlInput, taskId: string): AutocuaInvestigation {
  if (taskId === "stripe-basil") return loadStripeBasilFixture();
  const text = readFileSync(url, "utf8");
  const raw = JSON.parse(text) as AutoCuaFixture & { ok?: boolean };
  if ("ok" in raw) return parseAutocuaOutput(text, input, { via: "recorded", id: `inv-${taskId}` });
  const inv = parseRecordedInvestigation(taskId, raw);
  return { ...inv, quote: inv.quote ?? extractQuote(inv.answer) };
}

export function extractQuote(answer: string): string {
  const quotes = [...answer.matchAll(/"([^"]+)"/g)]
    .map((m) => m[1]?.trim() ?? "")
    .filter((q) => q.length >= 12 && /\s/.test(q));
  if (quotes.length > 0) return quotes.sort((a, b) => b.length - a.length)[0]!;
  return (answer.split(/(?<=[.!?])\s+/)[0] ?? answer).trim();
}

function pickSourceUrl(urls: string[], fallbackUrl?: string): string {
  const visited = urls.filter((u) => u.length > 0);
  return (visited.length > 1 ? visited[visited.length - 1] : visited[0]) ?? fallbackUrl ?? "";
}

/**
 * AutoCua's `--json` stdout as a storable core Investigation (plus its evidence quote).
 * `input` is the crawl (task and seed URL) or just the seed URL, used when none was visited.
 */
export function parseAutocuaOutput(
  stdout: string,
  input: string | Partial<CrawlInput> = {},
  meta: { via?: Investigation["via"]; id?: string; failureId?: string } = {},
): AutocuaInvestigation {
  const { task = "", url: fallbackUrl } = typeof input === "string" ? { url: input } : input;
  const trimmed = stdout.trim();
  if (!trimmed) throw new Error("autocua produced empty stdout");
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`autocua stdout is not valid JSON: ${(err as Error).message}`);
  }
  const raw = AutocuaRawResultSchema.parse(parsed);
  if (!raw.ok || !raw.answer) {
    throw new Error(`autocua crawl failed: ${raw.error ?? "no answer returned"}`);
  }
  const answer = raw.answer.trim();
  const investigation = InvestigationSchema.parse({
    _id: meta.id ?? `inv-${randomUUID()}`,
    ...(meta.failureId && { failureId: meta.failureId }),
    question: task,
    answer,
    sourceUrl: pickSourceUrl(raw.url_visited, fallbackUrl),
    quote: extractQuote(answer),
    via: meta.via ?? "autocua",
    foundAt: new Date(),
  });
  return investigation as AutocuaInvestigation;
}

const defaultRunner: ExecRunner = async (file, args, opts) => {
  const { stdout, stderr } = await execFileAsync(file, args, { encoding: "utf8", timeout: opts?.timeoutMs });
  return { stdout, stderr };
};

function classifyError(err: unknown, timeoutMs: number): InvestigationError {
  if (err instanceof InvestigationError) return err;
  const e = err as { code?: string | number; message?: string; killed?: boolean };
  if (e.killed || /timed? ?out/i.test(e.message ?? "")) {
    return new InvestigationError("timeout", `autocua timed out after ${timeoutMs}ms`, { cause: err });
  }
  if (typeof e.code === "string") {
    return new InvestigationError("spawn", `autocua launch failed (${e.code}): ${e.message}`, { cause: err });
  }
  if (typeof e.code === "number") {
    return new InvestigationError("exit", `autocua exited with code ${e.code}: ${e.message}`, { cause: err });
  }
  return new InvestigationError("parse", e.message ?? String(err), { cause: err });
}

export async function crawlWithAutocua(input: CrawlInput, options: CrawlOptions = {}): Promise<AutocuaInvestigation> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const run = options.runner ?? defaultRunner;
  const args = buildCrawlArgs(input, { ...options, timeoutMs });
  try {
    const { stdout } = await run(resolveAutocuaBin(options.bin), args, { timeoutMs });
    return parseAutocuaOutput(stdout, input);
  } catch (err) {
    const failure = classifyError(err, timeoutMs);
    const taskId = taskIdFor(input);
    if (!taskId) throw failure;
    // The fallback policy (#71): a timeout, bad exit or bad JSON falls back to the task's recorded answer.
    const d = decide<never>(failure, taskId, { budget: { allowFixture: options.fallbackToFixture !== false } });
    // The stage keeps its #159 guarantee: on the demo task even a missing binary falls back.
    const url = d.action === "use-fixture" ? d.fixtureUrl : d.action === "fail" && d.reason === "ineligible-failure" && taskId === "stripe-basil" ? resolveFixture(taskId) : undefined;
    if (!url) throw failure;
    // Honest about it: the recorded answer says via "recorded" on screen, and the reason is logged.
    (options.onFallback ?? stderrFallback)({ msg: "autocua fallback", reason: failure.reason, error: failure.message });
    return { ...loadFixture(url, input, taskId), via: "recorded" };
  }
}

const defaultSpawnRunner: SpawnRunner = (file, args, { stdio, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const child = nodeSpawn(file, args, { stdio });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new InvestigationError("timeout", `autocua watch timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on("error", (err) => { clearTimeout(timer); reject(classifyError(err, timeoutMs)); });
    child.on("close", (code) => { clearTimeout(timer); resolve(code ?? 1); });
  });

export async function watchWithAutocua(
  input: CrawlInput,
  options: WatchOptions = {},
): Promise<{ exitCode: number; args: string[] }> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const args = buildWatchArgs(input, { ...options, timeoutMs });
  const run = options.spawnRunner ?? defaultSpawnRunner;
  const exitCode = await run(resolveAutocuaBin(options.bin), args, { stdio: "inherit", timeoutMs });
  if (exitCode !== 0) throw new InvestigationError("exit", `autocua watch exited with code ${exitCode}`);
  return { exitCode, args };
}

/** The AutoCua CLI behind the shared adapter port, so the agent's investigate step plugs in without glue. */
export class AutoCuaCli implements AutoCuaAdapter {
  private readonly options: CrawlOptions;
  constructor(options: CrawlOptions = {}) {
    this.options = options;
  }

  async investigate(req: { question: string; url: string; failureId?: string }): Promise<Investigation> {
    const found = await crawlWithAutocua({ task: req.question, url: req.url }, this.options);
    return req.failureId ? { ...found, failureId: req.failureId } : found;
  }
}
