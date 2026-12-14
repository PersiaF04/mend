import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { versionLine } from "../version.ts";

// Boots the real server on Atlas Local in CI. Set MONGODB_TEST_URI to run locally.
const uri = process.env.MONGODB_TEST_URI;
test("index.ts boots: version banner, JSON logs, health, readiness and version", { skip: !uri && "MONGODB_TEST_URI not set", timeout: 60_000 }, async () => {
  const child = spawn(process.execPath, [new URL("./index.ts", import.meta.url).pathname], {
    env: { ...process.env, MONGODB_URI: uri, MONGODB_DB: `mend_boot_${Date.now()}`, PORT: "0", MEND_TRIGGER_TOKEN: "" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const lines = createInterface({ input: child.stdout! });
    const out: string[] = [];
    let port = 0;
    for await (const line of lines) {
      out.push(line);
      if (out.length > 1) {
        const entry = JSON.parse(line) as { msg: string; port?: number };
        if (entry.msg === "listening") {
          port = entry.port!;
          break;
        }
      }
    }
    assert.equal(out[0], versionLine(), "first line is the version banner");
    const base = `http://127.0.0.1:${port}`;
    assert.deepEqual(await (await fetch(`${base}/healthz`)).json(), { ok: true });
    assert.equal((await fetch(`${base}/readyz`)).status, 200);
    assert.equal(((await (await fetch(`${base}/api/version`)).json()) as { version: string }).version.length > 0, true);
    assert.equal((await fetch(`${base}/api/changes/chg-stripe-basil/ship`, { method: "POST" })).status, 401, "shipping stays closed without a token");
  } finally {
    child.kill("SIGTERM");
  }
});
