import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The repo root, two levels up from this file (src/version.ts). */
const ROOT = new URL("../", import.meta.url);

export interface VersionInfo {
  version: string;
  sha: string;
}

/** Reads VERSION, the single source of truth for Mend's version. */
export function readVersion(root: URL = ROOT): string {
  return readFileSync(new URL("VERSION", root), "utf8").trim();
}

/**
 * The git short SHA: MEND_GIT_SHA (injected at build), then GITHUB_SHA,
 * then `git rev-parse`, then "unknown" outside a checkout.
 */
export function readSha(env: NodeJS.ProcessEnv = process.env): string {
  const injected = env.MEND_GIT_SHA ?? env.GITHUB_SHA;
  if (injected) return injected.slice(0, 7);
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

let cached: VersionInfo | undefined;

/** Version and SHA, read once. `GET /api/version` returns this. */
export function versionInfo(): VersionInfo {
  cached ??= { version: readVersion(), sha: readSha() };
  return cached;
}

/** The one-line banner the server and CLI print at startup: `mend 0.1.0 (abc1234)`. */
export function versionLine(info: VersionInfo = versionInfo()): string {
  return `mend ${info.version} (${info.sha})`;
}
