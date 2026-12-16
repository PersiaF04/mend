import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

// matchMedia is read lazily per call so test stubs apply and missing
// implementations (jsdom, SSR) degrade to "no preference".
const subscribe = (onChange: () => void) => {
  const mql = typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : undefined;
  mql?.addEventListener?.("change", onChange);
  return () => mql?.removeEventListener?.("change", onChange);
};

const getSnapshot = () =>
  typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches;

/** True while the user prefers reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
