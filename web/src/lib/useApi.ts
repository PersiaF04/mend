import { useEffect, useState } from "react";
import { apiGet } from "./api.ts";

export type ApiState = "loading" | "live" | "fixture";

/** Fetch a JSON endpoint once, falling back to fixture data when unavailable. */
export function useApi<T>(path: string, fixture: T): { data: T; state: ApiState } {
  const [result, setResult] = useState<{ data: T; state: ApiState }>({ data: fixture, state: "loading" });
  useEffect(() => {
    let alive = true;
    apiGet<T>(path)
      .then((data) => alive && setResult({ data, state: "live" }))
      .catch(() => alive && setResult({ data: fixture, state: "fixture" }));
    return () => {
      alive = false;
    };
  }, [path]);
  return result;
}
