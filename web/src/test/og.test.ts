// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- a plain .mjs build script, no types
import { svg } from "../../scripts/og.mjs";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)));

describe("the social card", () => {
  it("is committed exactly as the script builds it from today's tokens", () => {
    expect(read("../../public/og.svg").toString()).toBe(svg);
  });

  it("uses only design-token colours", () => {
    const tokens = read("../styles/tokens.css").toString();
    for (const [, name, value] of svg.matchAll(/--([\w-]+): ([^;]+);/g)) expect(tokens).toContain(`--${name}: ${value};`);
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("ships a 1200x630 PNG that index.html points scrapers at", () => {
    const png = read("../../public/og.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    const html = read("../../index.html").toString();
    for (const tag of ['property="og:image" content="/og.png"', 'property="og:title"', 'name="twitter:card" content="summary_large_image"'])
      expect(html).toContain(tag);
  });
});
