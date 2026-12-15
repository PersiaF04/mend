import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProofReplay } from "./ProofReplay.tsx";
import type { ProofRun } from "@core/types";

const runs: ProofRun[] = Array.from({ length: 4 }, (_, i) => ({ runId: `r${i}`, passed: true, checks: [] }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* The next beat's timeout is only scheduled once the previous beat's effect has
   flushed, so the clock advances one 120ms beat at a time, inside its own act. */
const beat = () => act(() => vi.advanceTimersByTime(120));

describe("ProofReplay", () => {
  beforeEach(() => vi.useFakeTimers());

  it("replays runs one per beat, counts up, then calls onDone", () => {
    const onDone = vi.fn();
    render(<ProofReplay runs={runs} before="undefined" after="Acme Ltd · £1,200" onDone={onDone} />);
    expect(screen.getByText(/— 0\/4/)).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();

    beat();
    beat();
    expect(screen.getByText(/— 2\/4/)).toBeInTheDocument();

    beat();
    beat();
    expect(screen.getByText("4/4")).toBeInTheDocument();
    expect(screen.getByText(/real alerts come out right/)).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps tiles out of the accessibility tree; the counter carries the progress", () => {
    render(<ProofReplay runs={runs} before="undefined" after="fixed" />);
    const list = screen.getByText(/Replaying/).parentElement!.querySelector("ol");
    expect(list).toHaveAttribute("aria-hidden", "true");
  });
});
