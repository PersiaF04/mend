/**
 * One error shape for the server's own routes (#858): `{ error: "<code>", message: "<sentence>" }`,
 * with the status that fits. A 500 adds `reqId`, so a report is one grep from its log line.
 * (The product routes keep `{ error: { code, message } }` for now; web/ reads that form.)
 */
import type { ServerResponse } from "node:http";

const CODES: Record<number, string> = {
  400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed",
  409: "conflict", 410: "gone", 413: "body_too_large", 429: "rate_limited",
  500: "internal", 501: "not_implemented", 502: "bad_gateway", 503: "unavailable",
};

export const errorCode = (status: number): string => CODES[status] ?? (status >= 500 ? "internal" : "error");

export interface ApiError { error: string; message: string; [extra: string]: unknown }

/** The body; `extra.error` overrides the status's default code. */
export const errorBody = (status: number, message: string, extra: Record<string, unknown> = {}): ApiError =>
  ({ error: errorCode(status), message, ...extra });

/** Answers the error, or just ends the response when a handler already started it (e.g. a stream). */
export function sendApiError(res: ServerResponse, status: number, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): void {
  if (res.headersSent) return void (res.writableEnded || res.end());
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(errorBody(status, message, extra)));
}

/** Lifts an older `{ error: "<sentence>", ...rest }` body into the shape; other bodies pass through. */
export function asApiError(status: number, body: unknown): unknown {
  const b = body as { error?: unknown; message?: unknown } | null;
  if (status < 400 || !b || typeof b.error !== "string" || b.message !== undefined) return body;
  return { ...b, ...errorBody(status, b.error) };
}
