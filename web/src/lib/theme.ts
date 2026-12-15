import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "mend-theme";

const system = (): Theme =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";

/** #469: the colour scheme. Saved choice wins over the system preference; the
 *  tokens in styles/tokens.css do the actual re-skinning. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    (typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "light") || (!localStorage.getItem?.(KEY) && system() === "light") ? "light" : "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(KEY, theme);
  }, [theme]);
  const set = useCallback((t: Theme) => setTheme(t), []);
  return [theme, set];
}
