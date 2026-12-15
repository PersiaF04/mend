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

/* The scan ticks every 150ms; each phase completes at a fixed beat count
   (4, 8 and 12), so the clock advances one beat at a time. */
const beat = (n = 1) => act(() => vi.advanceTimersByTime(150 * n));
const finishScan = () => beat(12);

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

  it("counts checked workflows live and marks each phase done as it finishes", () => {
    renderScan();
    expect(screen.getByText("0 of 42 workflows checked")).toBeInTheDocument();
    expect(screen.getAllByText("pending")).toHaveLength(2);
    expect(screen.getAllByText("in progress")).toHaveLength(1);
    beat(4);
    expect(screen.getAllByText("done")).toHaveLength(1);
    beat(4);
    expect(screen.getAllByText("done")).toHaveLength(2);
    beat(4);
    expect(screen.getAllByText("done")).toHaveLength(3);
    expect(screen.queryByText("pending")).not.toBeInTheDocument();
    expect(screen.getByText("42 of 42 workflows checked")).toBeInTheDocument();
  });

  it('"See the fix" navigates to the client detail page', () => {
    renderScan();
    finishScan();
    fireEvent.click(screen.getByRole("button", { name: "See the fix" }));
    expect(screen.getByRole("heading", { name: "Client detail" })).toBeInTheDocument();
  });
});
