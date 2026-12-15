import { useEffect, useState } from "react";
import { apiGet } from "./api.ts";

export type ApiState = "loading" | "live" | "fixture";

/** Fetch a JSON endpoint once, falling back to fixture data when unavailable. */
export function useApi<T>(path: string, fixture: T): { data: T; state: ApiState } {
  const [result, setResult] = useState<{ data: T; state: ApiState }>({ data: fixture, state: "loading" });
  useEffect(() => {
    let alive = true;
    apiGet<T>(path)
      // A wrong-shape body (e.g. the "{}" an API stub answers every route with)
      // counts as unavailable — the fixture keeps the page from crashing on it.
      .then((data) =>
        alive &&
        setResult(
          Array.isArray(fixture) && !Array.isArray(data) ? { data: fixture, state: "fixture" } : { data, state: "live" },
        ),
      )
      .catch(() => alive && setResult({ data: fixture, state: "fixture" }));
    return () => {
      alive = false;
    };
  }, [path]);
  return result;
}
