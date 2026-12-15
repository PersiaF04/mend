import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Approve } from "./Approve.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

// Real clock: vitest 3 + React 19 stalls fake-timer effect→setTimeout cascades.
// 50 fixture runs at 120ms a beat — Approve only arms when the last flips (~6s).
describe("Approve", () => {
  it("keeps Approve dimmed until the proof finishes, then lights it", async () => {
    render(<MemoryRouter><Approve /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Approve — checking the proof first" })).toBeDisabled();
    expect(
      await screen.findByRole("button", { name: "Approve" }, { timeout: 10000 }),
    ).toBeEnabled();
  }, 12000);
});
