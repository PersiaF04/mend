import { renderHook } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTheme } from "./theme.ts";

const prefers = (light: boolean) =>
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: light })));

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("useTheme", () => {
  it("follows the system preference when nothing is saved", () => {
    prefers(true);
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("defaults light when nothing is saved (Signal is light-first)", () => {
    prefers(false);
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe("light");
  });

  it("saves the choice and it beats the system next mount", () => {
    prefers(false);
    const first = renderHook(() => useTheme());
    act(() => first.result.current[1]("light"));
    expect(localStorage.getItem("mend-theme")).toBe("light");
    const second = renderHook(() => useTheme());
    expect(second.result.current[0]).toBe("light");
  });
});
