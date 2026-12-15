import { useEffect, useState } from "react";
import { apiGet } from "../../lib/api.ts";
import { Home } from "./Home.tsx";
import { Landing } from "./Landing.tsx";

/**
 * `/` — the public landing for signed-out visitors, Home for everyone in.
 * Uses apiGet directly: useApi would bounce a signed-out visitor to /sign-in
 * before the landing could render.
 */
export function Root() {
  const [auth, setAuth] = useState<"loading" | "in" | "out">("loading");
  useEffect(() => {
    let alive = true;
    apiGet("/api/me").then(
      () => { if (alive) setAuth("in"); },
      () => { if (alive) setAuth("out"); }
    );
    return () => { alive = false; };
  }, []);
  // While the check is in flight, show the landing rather than flash the wrong page.
  if (auth !== "in") return <Landing />;
  return <Home />;
}
