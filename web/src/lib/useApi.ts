import { useCallback, useEffect, useState } from "react";
import { ApiError, apiGet } from "./api.ts";

/**
 * loading → live (the API answered), fixture (the API is unreachable: the only time a
 * page shows "Example data"), or signed-out (401: the visitor is sent to /sign-in).
 */
export type ApiState = "loading" | "live" | "fixture" | "signed-out";

/** An array fixture wants an array; an object fixture wants each of its keys (e.g. `{ approvals }`). */
const wrongShape = (fixture: unknown, data: unknown): boolean =>
  Array.isArray(fixture)
    ? !Array.isArray(data)
    : !!fixture && typeof fixture === "object" && (!data || typeof data !== "object" || Object.keys(fixture).some((k) => !(k in data)));

/** Send a visitor without a session to the sign-in page, then back here (#640). */
export function toSignIn(loc: Pick<Location, "pathname" | "search" | "assign"> = window.location): void {
  if (loc.pathname.startsWith("/sign-in")) return;
  loc.assign(`/sign-in?next=${encodeURIComponent(loc.pathname + loc.search)}`);
}

/**
 * Fetch a JSON endpoint with the session cookie, falling back to fixture data when the
 * API is unreachable. A null path skips the call. `reload` refetches in place.
 */
export function useApi<T>(path: string | null, fixture: T): { data: T; state: ApiState; reload: () => void } {
  const [result, setResult] = useState<{ data: T; state: ApiState }>({ data: fixture, state: "loading" });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (path === null) return;
    let alive = true;
    apiGet<T>(path)
      // A wrong-shape body (e.g. the "{}" an API stub answers every route with)
      // counts as unavailable — the fixture keeps the page from crashing on it.
      .then((data) =>
        alive &&
        setResult(wrongShape(fixture, data) ? { data: fixture, state: "fixture" } : { data, state: "live" }),
      )
      .catch((err: unknown) => {
        if (!alive) return;
        const signedOut = err instanceof ApiError && err.status === 401;
        setResult((prev) => (prev.state === "live" && !signedOut ? prev : { data: fixture, state: signedOut ? "signed-out" : "fixture" }));
        if (signedOut) toSignIn();
      });
    return () => {
      alive = false;
    };
  }, [path, tick]);
  return { ...result, reload };
}
