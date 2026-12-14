// Lane 6 smoke test (#1): every screen in web/ is a self-contained page in Persia's plain design -
// mobile viewport, one <main>, the shared mend.css, and the "Example data" badge that marks mock
// content on screen. New screens are picked up automatically.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const web = fileURLToPath(new URL(".", import.meta.url));
const screens = readdirSync(web).filter((f) => f.endsWith(".html"));

assert.ok(screens.length > 0, "web/ has at least one screen");

for (const file of screens) {
  test(`${file}: a self-contained 390px screen in the plain design`, () => {
    const html = readFileSync(join(web, file), "utf8");
    assert.match(html, /<meta name="viewport" content="width=device-width/, "mobile viewport meta");
    assert.match(html, /href="mend\.css"/, "shared stylesheet");
    assert.equal((html.match(/<main\b/g) ?? []).length, 1, "exactly one <main> landmark");
    assert.match(html, /Example data/, "mock content is labelled on screen");
  });
}
