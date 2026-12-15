import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "mend-theme";

const system = (): Theme =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";

/** #469: the colour scheme. Saved choice wins over the system preference; the
 *  tokens in styles/tokens.css do the actual re-skinning. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    typeof localStorage !== "undefined" && localStorage.getItem(KEY) ? (localStorage.getItem(KEY) as Theme) : system());
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const set = useCallback((t: Theme) => { localStorage.setItem(KEY, t); setTheme(t); }, []);
  return [theme, set];
}
