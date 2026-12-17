import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WatchAside } from "./WatchAside.tsx";
import type { WatchSummary } from "../../lib/hooks.ts";

afterEach(cleanup); // vitest globals are off, so RTL's auto-cleanup doesn't run

// NumberFlow is a custom element jsdom never upgrades — render the value plainly.
vi.mock("@number-flow/react", () => ({
  default: ({ value, suffix }: { value: number; suffix?: string }) => <span data-testid="number-flow">{value}{suffix}</span>,
}));

const watch: WatchSummary = {
  runsCheckedToday: 41,
  outputsCheckedToday: 23,
  wrongToday: 0,
  lastCheckedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  recent: [],
  healthy: 3,
  unknown: 0,
  broken: 0,
};

describe("WatchAside (#886)", () => {
  it("shows today's counts with a relative last-checked time", () => {
    render(<WatchAside watch={watch} />);
    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
    const sum = screen.getByText(/runs checked/);
    expect(sum).toHaveTextContent("41 runs checked · 23 outputs read");
    expect(sum).toHaveTextContent("last checked 5 min ago");
  });

  it("names the wrong count when a check found one", () => {
    render(<WatchAside watch={{ ...watch, wrongToday: 2 }} />);
    expect(screen.getByText("2 wrong")).toBeInTheDocument();
  });

  it("rolls each count with CountUp, and renders them plainly under reduced motion (#988)", () => {
    const { rerender } = render(<WatchAside watch={{ ...watch, wrongToday: 2 }} />);
    expect(screen.getAllByTestId("number-flow")).toHaveLength(3);
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      rerender(<WatchAside watch={{ ...watch, runsCheckedToday: 42, wrongToday: 2 }} />);
      expect(screen.queryByTestId("number-flow")).toBeNull();
      expect(screen.getByText(/runs checked/)).toHaveTextContent("42 runs checked · 23 outputs read · 2 wrong");
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("keeps a calm placeholder while the first summary is loading", () => {
    render(<WatchAside watch={null} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Waiting for the first check.");
    expect(status.closest("section")!.querySelector("p")).toBeNull();
    // #988: the kit's Skeleton bars hold the space, in their final widths.
    const bars = [...status.parentElement!.querySelectorAll<HTMLElement>("[class*='skeleton']")];
    expect(bars.map((b) => b.style.width)).toEqual(["100%", "76%", "48%"]);
  });

  it("explains the empty Atlas rail in one line", () => {
    render(<WatchAside watch={watch} />);
    expect(screen.getByText("The first Atlas write will land here, live.")).toBeInTheDocument();
    expect(screen.getByLabelText("Atlas writes, live")).toBeInTheDocument();
  });
});
