/** Consistent JSON errors for the product routes: `{ error: { code, message } }`. */
import type { ServerResponse } from "node:http";

/** Default `code` for an error thrown as `new HttpError(status, message)` (the service routes' form). */
const CODES: Record<number, string> = { 400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 409: "conflict", 410: "gone", 413: "body_too_large", 429: "rate_limited" };

/**
 * The one HttpError (#293): product routes throw `(status, code, message)`, the service
 * routes `(status, message)`. Either way the server maps it to its status, never a 500.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = message === undefined ? (CODES[status] ?? "error") : code;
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
