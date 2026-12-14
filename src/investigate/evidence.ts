import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Investigation } from "../core/types.ts";

const execFileAsync = promisify(execFile);

export interface Evidence {
  screenshotPath?: string;
  capturedAt: string;
  url: string;
}

export type InvestigationInput = Pick<Investigation, "answer" | "sourceUrl"> &
  Partial<Omit<Investigation, "answer" | "sourceUrl">> & { quote: string };

export type InvestigationWithEvidence<T extends InvestigationInput = Investigation & { quote: string }> = T & {
  evidence: Evidence;
};

export interface EvidenceBundle {
  answer: string;
  sourceUrl: string;
  quote: string;
  evidence: Evidence;
}

export type CommandRunner = (cmd: string, args: string[]) => Promise<void>;

export interface CaptureOptions {
  screenshotBytes?: Uint8Array;
  screenshotPath?: string;
  runner?: CommandRunner;
}

export interface PersistEvidenceOptions {
  capture?: (pageUrl: string, outPath: string) => Promise<string | undefined>;
  captureOptions?: CaptureOptions;
  bundleFileName?: string;
  screenshotFileName?: string;
  now?: () => Date;
}

/** A stuck browser can't hang the step: the screenshot is killed after a minute. */
export const SCREENSHOT_EXEC_OPTIONS = { timeout: 60_000, killSignal: "SIGKILL", maxBuffer: 10 * 1024 * 1024 } as const;
const defaultRunner: CommandRunner = async (cmd, args) => { await execFileAsync(cmd, args, SCREENSHOT_EXEC_OPTIONS); };

function assertHttpUrl(value: string, label: string): string {
  const trimmed = value.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label} must use http or https: ${value}`);
  }
  return trimmed;
}

export async function captureEvidence(pageUrl: string, outPath: string, options: CaptureOptions = {}): Promise<string | undefined> {
  const validUrl = assertHttpUrl(pageUrl, "pageUrl");
  if (options.screenshotBytes !== undefined) {
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, options.screenshotBytes);
    return outPath;
  }
  if (options.screenshotPath !== undefined) return options.screenshotPath;
  await mkdir(dirname(outPath), { recursive: true });
  try {
    await (options.runner ?? defaultRunner)("autocua", ["screenshot", validUrl, "--out", outPath]);
    return outPath;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
    throw err;
  }
}

export async function persistEvidence<T extends InvestigationInput>(
  investigation: T,
  outDir: string,
  options: PersistEvidenceOptions = {},
): Promise<InvestigationWithEvidence<T>> {
  const answer = investigation.answer?.trim() ?? "";
  if (!answer) throw new Error("Investigation answer is required");
  const quote = investigation.quote?.trim() ?? "";
  if (!quote) throw new Error("Evidence quote is required");
  const sourceUrl = assertHttpUrl(investigation.sourceUrl ?? "", "sourceUrl");

  const screenshotOut = join(outDir, options.screenshotFileName ?? "screenshot.png");
  const capture = options.capture ?? ((url, out) => captureEvidence(url, out, options.captureOptions));
  const screenshotPath = await capture(sourceUrl, screenshotOut);
  const evidence: Evidence = {
    url: sourceUrl,
    capturedAt: (options.now?.() ?? new Date()).toISOString(),
    ...(screenshotPath ? { screenshotPath } : {}),
  };

  const bundle: EvidenceBundle = { answer, sourceUrl, quote, evidence };
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, options.bundleFileName ?? "evidence.json"), `${JSON.stringify(bundle, null, 2)}\n`);
  return { ...investigation, answer, sourceUrl, quote, evidence };
}
