import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * #471 — per-route document titles. First match wins; keep parameterized
 * patterns (regex) above their static siblings.
 */
const TITLES: [RegExp, string][] = [
  [/^\/$/, "Mend"],
  [/^\/sign-in$/, "Mend — sign in"],
  [/^\/break$/, "Mend — the fix"],
  [/^\/approve$/, "Mend — approve"],
  [/^\/approvals$/, "Mend — approvals"],
  [/^\/fixed$/, "Mend — fixed"],
  [/^\/map$/, "Mend — blast radius"],
  [/^\/report$/, "Mend — client report"],
  [/^\/ship$/, "Mend — ship it"],
  [/^\/stage/, "Mend — live stage"],
  [/^\/clients\//, "Mend — client"],
  [/^\/clients$/, "Mend — clients"],
  [/^\/connections\//, "Mend — connection"],
  [/^\/connections$/, "Mend — connections"],
  [/^\/workflows$/, "Mend — workflows"],
  [/^\/activity$/, "Mend — activity"],
  [/^\/profile$/, "Mend — profile"],
  [/^\/invite\//, "Mend — join workspace"],
  [/^\/onboarding\//, "Mend — getting set up"],
  [/^\/settings\//, "Mend — settings"],
];

/** Mount once inside the router — keeps document.title in step with the route. */
export function RouteMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const match = TITLES.find(([re]) => re.test(pathname));
    document.title = match ? match[1] : "Mend";
  }, [pathname]);
  return null;
}
