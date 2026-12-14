import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HYPERFRAMES_PKG = "hyperframes@0.10.42";
export const LAUNCH_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUT = resolve(LAUNCH_DIR, "out/mend-launch.mp4");

export function buildHyperframesArgs(
  command: "check" | "render",
  opts: { dir?: string; out?: string; quality?: string; fps?: number } = {},
): string[] {
  const dir = opts.dir ?? LAUNCH_DIR;
  if (command === "check") return ["-y", HYPERFRAMES_PKG, "check", dir];
  return [
    "-y", HYPERFRAMES_PKG, "render", dir,
    "--output", opts.out ?? DEFAULT_OUT,
    "--fps", String(opts.fps ?? 30),
    "--quality", opts.quality ?? "looks",
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outIdx = process.argv.indexOf("--out");
  const out = outIdx > -1 && process.argv[outIdx + 1] ? resolve(process.argv[outIdx + 1]) : DEFAULT_OUT;
  const checkOnly = process.argv.includes("--check");
  const bin = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(bin, buildHyperframesArgs("check"), { stdio: "inherit" });
  if (!checkOnly) {
    mkdirSync(dirname(out), { recursive: true });
    execFileSync(bin, buildHyperframesArgs("render", { out }), { stdio: "inherit" });
  }
}
