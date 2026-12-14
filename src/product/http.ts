/** Consistent JSON errors for the product routes: `{ error: { code, message } }`. */
import type { ServerResponse } from "node:http";

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

export function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof HttpError) {
    const { issues, retryAfter } = err as HttpError & { issues?: unknown; retryAfter?: number };
    const headers: Record<string, string> = retryAfter ? { "retry-after": String(retryAfter) } : {};
    return sendJson(res, err.status, { error: { code: err.code, message: err.message, ...(issues ? { issues } : {}) } }, headers);
  }
  sendJson(res, 500, { error: { code: "internal", message: "something went wrong" } });
}
