import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { apiGet } from "../../lib/api.ts";
import { Home } from "./Home.tsx";
import { Landing } from "./Landing.tsx";

/**
 * `/` â€” the public landing for signed-out visitors, Home for everyone in.
 * Uses apiGet directly: useApi would bounce a signed-out visitor to /sign-in
 * before the landing could render.
 * Re-checks on every navigation to `/` (the location key changes even when the path
 * does not), so the landing's "try the demo" — which signs in and then navigates to
 * `/` — swaps to Home instead of looking like it did nothing.
 */
export function Root() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading");
  const { key } = useLocation();
  useEffect(() => {
    let alive = true;
    apiGet("/api/me").then(
      () => { if (alive) setAuth("in"); },
      () => { if (alive) setAuth("out"); }
    );
    return () => { alive = false; };
  }, [key]);
  // While the check is in flight, show the landing rather than flash the wrong page.
  if (auth !== "in") return <Landing />;
  return <Home />;
}
