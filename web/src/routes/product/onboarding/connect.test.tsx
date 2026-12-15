import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectPlatform } from "./connect.tsx";
import { loadProgress } from "./progress.ts";

const at = () =>
  render(
    <MemoryRouter initialEntries={["/onboarding/connect"]}>
      <Routes>
        <Route path="/onboarding/connect" element={<ConnectPlatform />} />
        <Route path="/onboarding/scan" element={<h1>First scan</h1>} />
      </Routes>
    </MemoryRouter>,
  );

const continueButton = () => screen.getByRole("button", { name: "Continue" });
const sampleCard = () => screen.getByRole("button", { name: /use sample data/i });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe("onboarding step 3 — connect n8n or sample data", () => {
  it("shows the step indicator and keeps Continue disabled until a path is chosen", () => {
    at();
    expect(screen.getByText("Step 3 of 4")).toBeInTheDocument();
    expect(screen.getByLabelText("n8n base URL")).toBeInTheDocument();
    expect(screen.getByLabelText("API key")).toBeInTheDocument();
    expect(screen.getByText("3 clients · 3 platforms · 50 recorded runs")).toBeInTheDocument();
    expect(continueButton()).toBeDisabled();
  });

  it("enables Continue once the sample-data card is selected", () => {
    at();
    fireEvent.click(sampleCard());
    expect(sampleCard()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Selected")).toBeInTheDocument();
    expect(continueButton()).toBeEnabled();
  });

  it("shows a pending then a success state on Test connection and enables Continue", () => {
    vi.useFakeTimers();
    at();
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));

    expect(screen.getByRole("button", { name: "Testing…" })).toBeDisabled();
    expect(screen.getByText("Testing connection…")).toBeInTheDocument();
    expect(continueButton()).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(screen.getByText("Connected — 42 workflows found")).toBeInTheDocument();
    expect(continueButton()).toBeEnabled();
  });

  it("navigates to /onboarding/scan on Continue", () => {
    at();
    fireEvent.click(sampleCard());
    fireEvent.click(continueButton());
    expect(screen.getByRole("heading", { name: "First scan" })).toBeInTheDocument();
    expect(loadProgress()).toEqual({ step: 4 });
  });
});
