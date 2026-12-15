import { describe, expect, it } from "vitest";
import { qr } from "./qr.ts";

const size = (v: number) => 17 + v * 4;

describe("qr", () => {
  it("builds a version-sized square with three finder patterns", () => {
    const m = qr("https://mend.example/stage/break?token=abc123");
    const n = m.length;
    expect([21, 25, 29, 33, 37]).toContain(n);
    for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      expect(m[r][c]).toBe(true);
      expect(m[r + 3][c + 3]).toBe(true);
      expect(m[r + 1][c + 1]).toBe(false);
    }
  });

  it("marks timing and the dark module, fits 104 bytes, refuses more", () => {
    const m = qr("x".repeat(104));
    const n = m.length;
    expect(m[n - 8][8]).toBe(true);
    for (let i = 8; i < n - 8; i++) expect(m[6][i]).toBe(i % 2 === 0);
    expect(() => qr("x".repeat(105))).toThrow();
  });
});
