/**
 * `npm run demo:check`: runs the e2e storyline against a running Mend server and prints
 * the stage checklist. For stage day: `MEND_TRIGGER_TOKEN=… npm run demo:check -- https://mend.example`.
 * It ships the Basil change and approves a fix, so re-seed before going live.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Mark = "pass" | "fail" | "pending";
export interface Line { mark: Mark; title: string; note?: string }

/** Reads test/e2e's STATUS.md back into checklist lines. */
export function parseStatus(md: string): Line[] {
  return md.split("\n").flatMap((l) => {
    const m = /^- \[(x| )\] (FAIL )?(.*?)(?: · (.*))?$/.exec(l);
    if (!m) return [];
    const mark: Mark = m[1] === "x" ? "pass" : m[2] ? "fail" : "pending";
    return [{ mark, title: m[3]!, ...(m[4] && { note: m[4] }) }];
  });
}

const ICON: Record<Mark, string> = { pass: "PASS", fail: "FAIL", pending: "WAIT" };

export function render(lines: Line[], url: string): string {
  const passed = lines.filter((l) => l.mark === "pass").length;
  const ok = lines.length > 0 && passed === lines.length;
  return [
    `Mend demo check against ${url}`,
    "",
    ...lines.map((l) => `  [${ICON[l.mark]}] ${l.title}${l.note ? `\n         ${l.note}` : ""}`),
    "",
    ok ? `READY: ${passed}/${lines.length} steps pass. Re-seed before going live.` : `NOT READY: ${passed}/${lines.length} steps pass.`,
  ].join("\n");
}

export async function main(argv = process.argv.slice(2), env = process.env): Promise<number> {
  const url = (argv[0] ?? env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  try {
    const res = await fetch(`${url}/readyz`);
    if (!res.ok) console.log(`warning: ${url}/readyz answered ${res.status} (is Atlas reachable?)`);
  } catch {
    console.log(`NOT READY: no Mend server answering at ${url}. Start it with \`node src/server/main.ts\`.`);
    return 2;
  }
  if (!env.MEND_TRIGGER_TOKEN) console.log("warning: MEND_TRIGGER_TOKEN is not set, so shipping and approving will stay pending");
  const status = join(mkdtempSync(join(tmpdir(), "mend-check-")), "STATUS.md");
  const story = fileURLToPath(new URL("../../test/e2e/storyline.test.ts", import.meta.url));
  spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=dot", story], {
    env: { ...env, E2E_BASE_URL: url, E2E_STATUS_FILE: status },
    stdio: "ignore",
  });
  let lines: Line[] = [];
  try {
    lines = parseStatus(readFileSync(status, "utf8"));
  } catch {
    console.log("NOT READY: the storyline didn't run (see `node --test test/e2e/storyline.test.ts`)");
    return 1;
  }
  console.log(render(lines, url));
  return lines.every((l) => l.mark === "pass") && lines.length ? 0 : 1;
}
