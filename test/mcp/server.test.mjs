import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { createHttpMendClient } from "../../src/mcp/client.ts";
import { createMcpServer, MCP_TOOLS, PROTOCOL_VERSION, serveStdio } from "../../src/mcp/server.ts";

function fakeClient() {
  const calls = [];
  return {
    calls,
    listImpacts: async (changeId) => (calls.push(["listImpacts", changeId]), [{ _id: "imp-1", changeId: changeId ?? "all" }]),
    searchFixes: async (query) => (calls.push(["searchFixes", query]), { results: [{ _id: "fix-1", query }] }),
    getProof: async (proofId) => (calls.push(["getProof", proofId]), { _id: proofId, verdict: "green" }),
    requestApproval: async (input) => (calls.push(["requestApproval", input]), { _id: "app-1", ...input, decision: "approved" }),
  };
}

test("initialize, notifications, and tools/list expose read-only annotations", async () => {
  const server = createMcpServer(fakeClient());
  assert.equal((await server.handle({ jsonrpc: "2.0", id: 1, method: "initialize" })).result.protocolVersion, PROTOCOL_VERSION);
  assert.equal(await server.handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const list = await server.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.result.tools.map((t) => [t.name, t.annotations.readOnlyHint]), [
    ["list_impacts", true], ["search_fixes", true], ["get_proof", true], ["request_approval", false],
  ]);
  assert.equal(list.result.tools.length, MCP_TOOLS.length);
});

test("tools/call dispatches all four tools and surfaces validation or client errors", async () => {
  const client = fakeClient();
  const server = createMcpServer(client);
  const call = (id, name, args) => server.handle({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

  assert.equal(JSON.parse((await call(1, "list_impacts", { changeId: "chg-basil" })).result.content[0].text)[0].changeId, "chg-basil");
  assert.equal(JSON.parse((await call(2, "search_fixes", { query: "invoice.subscription" })).result.content[0].text).results[0]._id, "fix-1");
  assert.equal(JSON.parse((await call(3, "get_proof", { proofId: "prf-1" })).result.content[0].text).verdict, "green");
  assert.equal(JSON.parse((await call(4, "request_approval", { proofId: "prf-1", by: "agent-a" })).result.content[0].text).by, "agent-a");
  assert.equal((await call(5, "drop_db", {})).error.code, -32602);
  assert.equal((await call(6, "search_fixes", {})).error.code, -32602);
  assert.equal((await server.handle({ jsonrpc: "2.0", id: 7, method: "unknown/method" })).error.code, -32601);

  const errServer = createMcpServer({ ...fakeClient(), getProof: async () => { throw new Error("Mend API 404: not found"); } });
  const errRes = await errServer.handle({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "get_proof", arguments: { proofId: "missing" } } });
  assert.equal(errRes.result.isError, true);
  assert.match(errRes.result.content[0].text, /404/);
});

test("serveStdio frames JSON-RPC and createHttpMendClient hits expected Mend HTTP routes", async () => {
  const [input, output] = [new PassThrough(), new PassThrough()];
  let raw = "";
  output.on("data", (c) => { raw += c.toString(); });
  const done = serveStdio(createMcpServer(fakeClient()), input, output);
  input.end(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\nnot-json\n`);
  await done;
  const [r1, r2] = raw.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(r1.result, {});
  assert.equal(r2.error.code, -32700);

  const seen = [];
  const client = createHttpMendClient({
    baseUrl: "http://mend.test/", token: "fake-token",
    fetch: async (url, init) => {
      seen.push([init?.method ?? "GET", String(url), init?.headers?.authorization, init?.body]);
      return String(url).endsWith("/missing")
        ? new Response(JSON.stringify({ error: "not found" }), { status: 404 })
        : new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  await client.listImpacts("chg-1");
  await client.searchFixes("invoice.subscription");
  await client.getProof("prf-1");
  await client.requestApproval({ proofId: "prf-1", by: "mcp" });
  await assert.rejects(() => client.getProof("missing"), /Mend API 404: not found/);
  assert.deepEqual(seen.slice(0, 4).map(([m, u]) => [m, u]), [
    ["GET", "http://mend.test/api/impacts?changeId=chg-1"], ["GET", "http://mend.test/api/search?q=invoice.subscription"],
    ["GET", "http://mend.test/api/proofs/prf-1"], ["POST", "http://mend.test/api/approvals"],
  ]);
  assert.equal(seen[3][2], "Bearer fake-token");
  assert.deepEqual(JSON.parse(seen[3][3]), { proofId: "prf-1", by: "mcp" });
});
