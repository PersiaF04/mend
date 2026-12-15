import { describe, expect, it } from "vitest";
import { relativeTime } from "./time.ts";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("relativeTime (#723)", () => {
  it("says just now under a minute, then minutes, hours, days", () => {
    expect(relativeTime(ago(12_000), NOW)).toBe("just now");
    expect(relativeTime(ago(44_000), NOW)).toBe("just now");
    expect(relativeTime(ago(4 * 60_000), NOW)).toBe("4 min ago");
    expect(relativeTime(ago(27 * 3_600_000), NOW)).toBe("27 h ago");
    expect(relativeTime(ago(3 * 86_400_000), NOW)).toBe("3 d ago");
  });

  it("never goes negative on clock skew or a bad string", () => {
    expect(relativeTime(new Date(NOW + 5_000), NOW)).toBe("just now");
    expect(relativeTime("not a date", NOW)).toBe("just now");
  });
});
