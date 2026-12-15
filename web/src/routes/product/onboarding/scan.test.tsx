import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadProgress, saveProgress } from "./progress.ts";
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

/* The scan ticks every 150ms in real time (about 1.8s end to end); each
   findBy wait polls until that moment lands. Fake timers stall the
   effect->timeout cascade in this stack, so the suite rides the real clock. */

describe("onboarding step 4 — first scan", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("plays the scan phases in order, then lands on the demo alert", async () => {
    renderScan();
    expect(screen.getByText("Step 4 of 4")).toBeInTheDocument();
    for (const text of PHASES) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Acme Corp — Send invoice (n8n)" })).not.toBeInTheDocument();

    const alert = await screen.findByRole("heading", { name: "Acme Corp — Send invoice (n8n)" }, { timeout: 5000 });
    expect(alert).toBeInTheDocument();
    expect(screen.getByText("The next Stripe invoice won't include the field this workflow reads.")).toBeInTheDocument();
    expect(screen.getByText("reads invoice.subscription, which Stripe removed")).toBeInTheDocument();
  });

  it("counts checked workflows live and marks each phase done as it finishes", async () => {
    renderScan();
    expect(screen.getByText("0 of 42 workflows checked")).toBeInTheDocument();
    expect(screen.getAllByText("pending")).toHaveLength(2);
    expect(screen.getAllByText("in progress")).toHaveLength(1);
    expect(await screen.findByText("42 of 42 workflows checked", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByText("done")).toHaveLength(3);
    expect(screen.queryByText("pending")).not.toBeInTheDocument();
  });

  it("reports per-platform progress and a live break tally", async () => {
    renderScan();
    expect(screen.getByText("n8n")).toBeInTheDocument();
    expect(screen.getByText("checking 0 of 42")).toBeInTheDocument();
    expect(screen.getByText("Scanning")).toBeInTheDocument();
    expect(await screen.findByText("7 will break", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText("42 workflows · 7 will break", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("Scan complete")).toBeInTheDocument();
  });

  it('"See the fix" clears saved progress and navigates to the client detail page', async () => {
    saveProgress({ step: 4 });
    renderScan();
    fireEvent.click(await screen.findByRole("button", { name: "See the fix" }, { timeout: 5000 }));
    expect(await screen.findByRole("heading", { name: "Client detail" })).toBeInTheDocument();
    expect(loadProgress()).toBeNull();
  });
});
