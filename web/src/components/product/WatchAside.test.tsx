import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WatchAside } from "./WatchAside.tsx";
import type { WatchSummary } from "../../lib/hooks.ts";

afterEach(cleanup); // vitest globals are off, so RTL's auto-cleanup doesn't run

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

  it("keeps a calm placeholder while the first summary is loading", () => {
    render(<WatchAside watch={null} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Waiting for the first check.");
    expect(status.querySelector("p")).toBeNull();
  });

  it("explains the empty Atlas rail in one line", () => {
    render(<WatchAside watch={watch} />);
    expect(screen.getByText("The first Atlas write will land here, live.")).toBeInTheDocument();
    expect(screen.getByLabelText("Atlas writes, live")).toBeInTheDocument();
  });
});
