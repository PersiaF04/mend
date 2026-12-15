// @vitest-environment node
// The app shell at 390 (docs/QUALITY.md §9): the nav must not widen the page, nothing may sit on a
// white default body, and the design's typefaces must load. The quality gate proves the pixels;
// this pins the rules that produce them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("app shell", () => {
  it("swaps the inline nav for a fixed bottom tab bar on a phone", () => {
    const phone = read("../components/shell/shell.module.css").split("@media (max-width: 900px)")[1] ?? "";
    expect(phone).toMatch(/\.nav\s*{[^}]*display:\s*none/);
    expect(phone).toMatch(/\.bottomnav\s*{[^}]*display:\s*flex[^}]*position:\s*fixed/s);
    // Content stays clear of the fixed bar.
    const appPhone = read("../App.module.css").split("@media (max-width: 900px)")[1] ?? "";
    expect(appPhone).toMatch(/\.wrap\s*{[^}]*padding:\s*16px 16px 96px/);
  });

  it("resets the body margin and paints the ground behind everything", () => {
    expect(read("../main.tsx")).toContain('import "./styles/base.css"');
    expect(read("../styles/base.css")).toMatch(/html,\s*body\s*{[^}]*margin:\s*0;[^}]*background:\s*var\(--ground\)/);
  });

  it("shows only the logo and a sign-in link to a signed-out visitor", () => {
    const tsx = read("../components/shell/Shell.tsx");
    // Visitors get no switcher, product nav, account menu or bottom tab bar.
    expect(tsx).toMatch(/if \(!me\?\.user\) \{\s*return \(/);
    expect(tsx).toContain('to="/sign-in"');
    expect(tsx).toMatch(/exclude\.includes\(pathname\) \|\| !me\?\.user\) return null/);
  });

  it("loads Instrument Sans and IBM Plex Mono like design/, self-hosted", () => {
    const main = read("../main.tsx");
    expect(main).toContain('import "@fontsource-variable/instrument-sans"');
    expect(main).toContain('import "@fontsource/ibm-plex-mono"');
    // #524: fonts are bundled, not fetched — no Google Fonts links may return.
    expect(read("../../index.html")).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });
});
