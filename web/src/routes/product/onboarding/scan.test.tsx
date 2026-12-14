import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstScan } from "./scan.tsx";

const PHASES = [
  "Checking 42 workflows against the Stripe change",
  "7 workflows will break",
  "Pinpointing the first breakage",
];

const renderScan = () =>
  render(
    <MemoryRouter initialEntries={["/onboarding/scan"]}>
      <Routes>
        <Route path="/onboarding/scan" element={<FirstScan />} />
        <Route path="/clients" element={<h1>Client detail</h1>} />
      </Routes>
    </MemoryRouter>,
  );

/* Each phase's timer is only scheduled once the previous phase's state update
   has flushed, so the clock advances one 600ms beat at a time. */
const beat = () => act(() => vi.advanceTimersByTime(600));
const finishScan = () => {
  beat();
  beat();
  beat();
};

describe("onboarding step 4 — first scan", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("plays the scan phases in order, then lands on the demo alert", () => {
    renderScan();
    expect(screen.getByText("Step 4 of 4")).toBeInTheDocument();
    for (const text of PHASES) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Acme Corp — Send invoice (n8n)" })).not.toBeInTheDocument();

    finishScan();
    for (const text of PHASES) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Acme Corp — Send invoice (n8n)" })).toBeInTheDocument();
    expect(screen.getByText("The next Stripe invoice won't include the field this workflow reads.")).toBeInTheDocument();
    expect(screen.getByText("reads invoice.subscription, which Stripe removed")).toBeInTheDocument();
  });

  it("marks each phase done as it finishes", () => {
    renderScan();
    expect(screen.getAllByText("pending")).toHaveLength(3);
    beat();
    expect(screen.getAllByText("done")).toHaveLength(1);
    beat();
    beat();
    expect(screen.getAllByText("done")).toHaveLength(3);
    expect(screen.queryByText("pending")).not.toBeInTheDocument();
  });

  it('"See the fix" navigates to the client detail page', () => {
    renderScan();
    finishScan();
    fireEvent.click(screen.getByRole("button", { name: "See the fix" }));
    expect(screen.getByRole("heading", { name: "Client detail" })).toBeInTheDocument();
  });
});
