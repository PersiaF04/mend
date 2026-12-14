import { execFile as nodeExecFile } from "node:child_process";
import { promisify } from "node:util";
import { AutocuaRawResultSchema, InvestigationSchema, type Investigation } from "./types.ts";

const execFileAsync = promisify(nodeExecFile);

export const STRIPE_BASIL_TASK =
  "find what replaced invoice.subscription in Stripe's Basil changelog";
export const STRIPE_CHANGELOG_URL = "https://docs.stripe.com/changelog";

export interface CrawlInput {
  task: string;
  url: string;
}

export type ExecRunner = (file: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;

export interface CrawlOptions {
  bin?: string;
  provider?: string;
  model?: string;
  maxSteps?: number;
  runner?: ExecRunner;
}

export function resolveAutocuaBin(bin?: string): string {
  return bin || process.env.AUTOCUA_BIN || "autocua";
}

export function buildCrawlArgs(input: CrawlInput, options: CrawlOptions = {}): string[] {
  const args = ["crawl", "--task", input.task, "--url", input.url, "--json"];
  if (options.provider) args.push("--provider", options.provider);
  if (options.model) args.push("--model", options.model);
  if (options.maxSteps !== undefined) args.push("--max-steps", String(options.maxSteps));
  return args;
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

const defaultRunner: ExecRunner = async (file, args) => {
  const { stdout, stderr } = await execFileAsync(file, args, { encoding: "utf8" });
  return { stdout, stderr };
};

export async function crawlWithAutocua(
  input: CrawlInput,
  options: CrawlOptions = {},
): Promise<Investigation> {
  const run = options.runner ?? defaultRunner;
  const { stdout } = await run(resolveAutocuaBin(options.bin), buildCrawlArgs(input, options));
  return parseAutocuaOutput(stdout, input.url);
}
