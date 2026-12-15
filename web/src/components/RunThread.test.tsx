import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RunThread, type ThreadRun } from "./RunThread.tsx";

const run = (min: number, ok = true, outputText: string | null = "Renewal due: Acme Gym · $1,200.00"): ThreadRun =>
  ({ at: new Date(Date.UTC(2026, 11, 18, 8, min)).toISOString(), ok, outputText });

describe("RunThread", () => {
  it("draws held ticks, a torn gap and a stitch on the first clean run after it", () => {
    render(<RunThread runs={[run(0), run(1), run(2, false), run(3), run(4)]} />);
    expect(screen.getAllByRole("img")).toHaveLength(5);
    expect(screen.getByRole("img", { name: /sent garbage/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /mended/i })).toBeInTheDocument();
    expect(screen.getByText(/5 runs, 1 wrong, mended 18 Dec/)).toBeInTheDocument();
  });

  it("sorts oldest to newest and caps the row at the newest 24", () => {
    const runs = Array.from({ length: 30 }, (_, i) => run(i));
    render(<RunThread runs={[...runs].reverse()} />);
    expect(screen.getAllByRole("img")).toHaveLength(24);
  });

  it("shows each run's time and posted text on the tick", () => {
    render(<RunThread runs={[run(0)]} />);
    expect(screen.getByRole("img", { name: /ran clean.*Renewal due: Acme Gym/ })).toBeInTheDocument();
  });

  it("says so when there are no runs, and labels example data", () => {
    render(<RunThread runs={[]} example />);
    expect(screen.getByText(/No runs yet/)).toBeInTheDocument();
    expect(screen.getByText("Example data")).toBeInTheDocument();
  });

  it("marks the newest run as the head of the thread", () => {
    const { container, rerender } = render(<RunThread runs={[run(0), run(1)]} />);
    expect(container.querySelectorAll('[role="img"]')[1].className).toMatch(/head/);
    rerender(<RunThread runs={[run(0), run(1), run(2, false)]} />);
    const ticks = container.querySelectorAll('[role="img"]');
    expect(ticks[2].className).toMatch(/head/);
    expect(ticks[2].className).toMatch(/torn/);
    expect(ticks[1].className).not.toMatch(/head/);
  });

  it("slides only a run that arrives after mount", () => {
    const { container, rerender } = render(<RunThread runs={[run(0), run(1)]} />);
    rerender(<RunThread runs={[run(0), run(1), run(2)]} />);
    const ticks = container.querySelectorAll('[role="img"]');
    expect(ticks[2].className).toMatch(/enter/);
    expect(ticks[0].className).not.toMatch(/enter/);
  });
});
