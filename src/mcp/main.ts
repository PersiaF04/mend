/**
 * `npm run mcp`: Mend's MCP server on stdio, for an assistant's MCP config.
 * Env: MEND_URL (default http://localhost:3000), MEND_TRIGGER_TOKEN (needed for request_approval).
 */
import { resolveBaseUrl } from "../cli/client.ts";
import { createHttpMendClient } from "./client.ts";
import { createMcpServer, serveStdio } from "./server.ts";

const client = createHttpMendClient({ baseUrl: resolveBaseUrl(process.env), token: process.env.MEND_TRIGGER_TOKEN });
await serveStdio(createMcpServer(client));
