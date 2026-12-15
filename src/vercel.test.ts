import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Vercel applies rewrites in order and the first match wins, so a route the API
// serves has to sit above the SPA catch-all or it opens the app instead (#441).
type Rewrite = { source: string; destination: string };
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  rewrites: Rewrite[];
  git: { deploymentEnabled: Record<string, boolean> };
};
const API = "/api/[...path]";
const SPA = "/"; // the React app at / (#632); cleanUrls makes /index.html a redirect (#683)

// Enough of path-to-regexp for the sources in vercel.json: literals, `:name*` and `:name(regex)`.
function toRegExp(source: string): RegExp {
  let re = "";
  for (let i = 0; i < source.length; ) {
    const param = /^(\/?):\w+(\*|\((.*)\))?/.exec(source.slice(i));
    if (!param) {
      re += source[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      i++;
      continue;
    }
    const [whole, slash, mod, inner] = param;
    if (mod === "*") re += `(?:${slash ? "/" : ""}.*)?`;
    else if (inner !== undefined) re += `${slash}(${inner})`;
    else re += `${slash}[^/]+`;
    i += whole.length;
  }
  return new RegExp(`^${re}$`);
}

const route = (path: string) => config.rewrites.find((r) => toRegExp(r.source).test(path))?.destination;

test("share links at /r/* reach the API function, above the SPA catch-all", () => {
  const share = config.rewrites.findIndex((r) => r.source === "/r/:path*");
  const spa = config.rewrites.findIndex((r) => r.destination === SPA);
  assert.ok(share >= 0, "missing the /r/:path* rewrite");
  assert.equal(config.rewrites[share].destination, API);
  assert.ok(share < spa, "/r/:path* must come before the SPA catch-all");
});

test("first-match routing sends API paths to the function and the rest to the SPA", () => {
  for (const p of ["/r/abc123", "/r/abc123/card.svg", "/api/share", "/api/r/abc123", "/healthz", "/readyz"]) {
    assert.equal(route(p), API, p);
  }
  for (const p of ["/", "/report", "/workflows/42", "/rules", "/reports/r/1"]) {
    assert.equal(route(p), SPA, p);
  }
});

test("every merge to main deploys; agent branches don't (#600)", () => {
  assert.equal((config as Record<string, unknown>).ignoreCommand, undefined, "no [deploy]-only gate");
  assert.equal(config.git.deploymentEnabled.main, true);
  assert.equal(config.git.deploymentEnabled["claude/**"], false);
});
