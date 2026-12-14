import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Regression for #305: the MCP server had no entry point an assistant could start.
test("npm run mcp starts a stdio server that lists Mend's tools", async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL("./main.ts", import.meta.url))], {
    env: { ...process.env, MEND_URL: "http://127.0.0.1:9" },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines: string[] = [];
  child.stdout.setEncoding("utf8").on("data", (d: string) => lines.push(...d.split("\n").filter(Boolean)));
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
  child.stdin.end(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
  const code = await new Promise((done) => child.on("close", done));
  assert.equal(code, 0);
  const [init, list] = lines.map((l) => JSON.parse(l));
  assert.equal(init.result.serverInfo.name, "mend-mcp");
  assert.deepEqual(list.result.tools.map((t: { name: string }) => t.name), ["list_impacts", "search_fixes", "get_proof", "request_approval"]);
});
