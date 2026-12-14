import { existsSync, readFileSync } from "node:fs";

/** Every route path declared in web/src/App.tsx (`path: "/…"`), in file order, without duplicates. */
export function appRoutes(source) {
  return [...new Set([...source.matchAll(/\bpath:\s*["'](\/[^"'*]*)["']/g)].map((m) => m[1]))];
}

/** The design/*.html page a ported demo route is drawn from: "/" → home.html, "/break" → break.html. */
export function designFor(route, designDir) {
  const file = `${designDir}/${route === "/" ? "home" : route.slice(1).replace(/\//g, "-")}.html`;
  return existsSync(file) ? file : null;
}

export const readRoutes = (appTsx) => appRoutes(readFileSync(appTsx, "utf8"));
