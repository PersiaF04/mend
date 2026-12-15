// Same-origin API client. Local dev can point at a running server with
// ?api=http://localhost:3000; production calls /api on the same origin.
// Every read has a fixture fallback so the stage never shows a blank screen.

export const apiBase = () =>
  new URLSearchParams(window.location.search).get("api")?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    method,
    // The session cookie rides along, also when ?api= points at another origin (#456).
    credentials: "include",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(`${method} ${path}: HTTP ${res.status}`, res.status);
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body: unknown) => request<T>("POST", path, body);
export const apiPatch = <T>(path: string, body: unknown) => request<T>("PATCH", path, body);
export const eventsUrl = () => `${apiBase()}/api/events`;

/** Resolve to the API result, or to the fixture when the API is unreachable. */
export async function orFixture<T>(call: Promise<T>, fixture: T): Promise<T> {
  return call.catch(() => fixture);
}
