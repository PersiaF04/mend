// @vitest-environment node
// The app shell at 390 (docs/QUALITY.md §9): the nav must not widen the page, nothing may sit on a
// white default body, and the design's typefaces must load. The quality gate proves the pixels;
// this pins the rules that produce them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("app shell", () => {
  it("gives the nav its own wrapping row on a phone", () => {
    const phone = read("../App.module.css").split("@media (max-width: 900px)")[1] ?? "";
    expect(phone).toMatch(/\.bar\s*{[^}]*flex-wrap:\s*wrap/);
    expect(phone).toMatch(/\.nav\s*{[^}]*width:\s*100%/);
  });

  it("resets the body margin and paints the ground behind everything", () => {
    expect(read("../main.tsx")).toContain('import "./styles/base.css"');
    expect(read("../styles/base.css")).toMatch(/html,\s*body\s*{[^}]*margin:\s*0;[^}]*background:\s*var\(--ground\)/);
  });

  it("loads Onest and JetBrains Mono like design/", () => {
    expect(read("../../index.html")).toContain("family=Onest:wght@400;600;800&family=JetBrains+Mono");
  });
});
