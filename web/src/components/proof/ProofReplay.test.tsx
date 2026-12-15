import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProofReplay } from "./ProofReplay.tsx";
import type { ProofRun } from "@core/types";

const runs: ProofRun[] = Array.from({ length: 4 }, (_, i) => ({ runId: "r" + i, passed: true, checks: [] }));

// Real clock, not fake timers: vitest 3 + React 19 stalls fake-timer
// effect→setTimeout cascades; four 120ms beats are fast enough live.
describe("ProofReplay", () => {
  it("replays runs one per beat, counts up, then calls onDone", async () => {
    const onDone = vi.fn();
    render(<ProofReplay runs={runs} before="undefined" after="Acme Ltd · £1,200" onDone={onDone} />);
    expect(screen.getByText(/Replaying last month's real alerts — 0\/4/)).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();

    expect(await screen.findByText(/— 2\/4/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText(/4\/4 real alerts come out right/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps tiles out of the accessibility tree; the counter carries the progress", () => {
    render(<ProofReplay runs={runs} before="undefined" after="fixed" />);
    const list = screen.getByText(/Replaying/).parentElement!.querySelector("ol");
    expect(list).toHaveAttribute("aria-hidden", "true");
  });
});
