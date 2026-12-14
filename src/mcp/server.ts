/** MCP (JSON-RPC 2.0) server for Mend: read-only tools plus request_approval. */
import { createInterface } from "node:readline";
import type { MendClient } from "./client.ts";

export const PROTOCOL_VERSION = "2025-03-26";

export interface McpToolSpec {
  name: "list_impacts" | "search_fixes" | "get_proof" | "request_approval";
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean };
}

export const MCP_TOOLS: readonly McpToolSpec[] = [
  { name: "list_impacts", description: "List workflows impacted by vendor API changes, optionally filtered by changeId.", inputSchema: { type: "object", properties: { changeId: { type: "string" } }, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "search_fixes", description: "Hybrid-search Mend's fix memory for past breaks matching an error or field path.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "get_proof", description: "Fetch a replay proof and its business-check verdict by proofId.", inputSchema: { type: "object", properties: { proofId: { type: "string" } }, required: ["proofId"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "request_approval", description: "Submit an approval request for a green proof so a human can apply the fix.", inputSchema: { type: "object", properties: { proofId: { type: "string" }, by: { type: "string" } }, required: ["proofId"], additionalProperties: false }, annotations: { readOnlyHint: false } },
];

export interface JsonRpcRequest { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown>; }
export interface JsonRpcResponse { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string }; }
export interface McpServer { handle(req: JsonRpcRequest): Promise<JsonRpcResponse | null>; }

const ok = (id: string | number | null, result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, result });
const fail = (id: string | number | null, code: number, message: string): JsonRpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });

function reqStr(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== "string" || !v.trim()) throw new RangeError(`${key} must be a non-empty string`);
  return v;
}

function optStr(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (v !== undefined && typeof v !== "string") throw new RangeError(`${key} must be a string`);
  return v;
}

export function createMcpServer(client: MendClient): McpServer {
  const callTool = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    if (name === "list_impacts") return client.listImpacts(optStr(args, "changeId"));
    if (name === "search_fixes") return client.searchFixes(reqStr(args, "query"));
    if (name === "get_proof") return client.getProof(reqStr(args, "proofId"));
    if (name === "request_approval") return client.requestApproval({ proofId: reqStr(args, "proofId"), by: optStr(args, "by") });
    throw new RangeError(`unknown tool: ${name}`);
  };

  return {
    async handle(req) {
      if (req.id === undefined) return null;
      const { id, method } = req;
      if (method === "initialize") return ok(id, { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: "mend-mcp", version: "0.1.0" } });
      if (method === "ping") return ok(id, {});
      if (method === "tools/list") return ok(id, { tools: MCP_TOOLS });
      if (method === "tools/call") {
        const p = req.params ?? {};
        const name = typeof p.name === "string" ? p.name : "";
        const args = (p.arguments && typeof p.arguments === "object" ? p.arguments : {}) as Record<string, unknown>;
        try {
          return ok(id, { content: [{ type: "text", text: JSON.stringify(await callTool(name, args)) }] });
        } catch (err) {
          return err instanceof RangeError ? fail(id, -32602, err.message) : ok(id, { isError: true, content: [{ type: "text", text: (err as Error).message }] });
        }
      }
      return fail(id, -32601, `method not found: ${method}`);
    },
  };
}

export async function serveStdio(server: McpServer, input: NodeJS.ReadableStream = process.stdin, output: NodeJS.WritableStream = process.stdout): Promise<void> {
  for await (const line of createInterface({ input })) {
    if (!line.trim()) continue;
    let res: JsonRpcResponse | null;
    try { res = await server.handle(JSON.parse(line) as JsonRpcRequest); } catch { res = fail(null, -32700, "parse error"); }
    if (res) output.write(`${JSON.stringify(res)}\n`);
  }
}
