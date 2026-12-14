// Lane 6 smoke test (#1): every screen in web/ is a self-contained page in Persia's plain design -
// mobile viewport, one <main>, the shared mend.css, and the "Example data" badge that marks mock
// content on screen. New screens are picked up automatically.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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

test("every local link resolves to a file in web/", () => {
  for (const file of screens) {
    const html = readFileSync(join(web, file), "utf8");
    for (const [, href] of html.matchAll(/href="([^"#]+)"/g)) {
      if (href.startsWith("http") || href.startsWith("mailto")) continue;
      assert.ok(existsSync(join(web, href)), `${file} links to missing ${href}`);
    }
  }
});

test("jargon stays behind a Details control on the break screen", () => {
  const html = readFileSync(join(web, "break.html"), "utf8");
  assert.match(html, /<details>\s*<summary>Details<\/summary>/);
});

test("the blast-radius map lights exactly the 7 affected automations", () => {
  const html = readFileSync(join(web, "map.html"), "utf8");
  assert.equal((html.match(/class="cell hit"/g) ?? []).length, 7);
});
