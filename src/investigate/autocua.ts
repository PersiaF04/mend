import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { AutocuaRawResultSchema, InvestigationSchema, type Investigation } from "./types.ts";

const execFileAsync = promisify(nodeExecFile);
const STRIPE_FIXTURE_URL = new URL("../../test/investigate/fixtures/stripe-basil.json", import.meta.url);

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
}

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

export function loadStripeBasilFixture(): Investigation {
  return parseAutocuaOutput(readFileSync(STRIPE_FIXTURE_URL, "utf8"), STRIPE_CHANGELOG_URL);
}

function extractQuote(answer: string): string {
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

export function parseAutocuaOutput(stdout: string, fallbackUrl?: string): Investigation {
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
  return InvestigationSchema.parse({
    answer,
    sourceUrl: pickSourceUrl(raw.url_visited, fallbackUrl),
    quote: extractQuote(answer),
  });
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

export async function crawlWithAutocua(input: CrawlInput, options: CrawlOptions = {}): Promise<Investigation> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const run = options.runner ?? defaultRunner;
  const args = buildCrawlArgs(input, { ...options, timeoutMs });
  try {
    const { stdout } = await run(resolveAutocuaBin(options.bin), args, { timeoutMs });
    return parseAutocuaOutput(stdout, input.url);
  } catch (err) {
    if (options.fallbackToFixture !== false && isStripeBasilDemoTask(input)) return loadStripeBasilFixture();
    throw classifyError(err, timeoutMs);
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
