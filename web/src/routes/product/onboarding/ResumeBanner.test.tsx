import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { loadProgress, ONBOARDING_KEY } from "./progress.ts";
import { ResumeBanner } from "./ResumeBanner.tsx";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const banner = () =>
  render(
    <MemoryRouter>
      <ResumeBanner />
    </MemoryRouter>,
  );

describe("ResumeBanner", () => {
  it("renders nothing when no progress is saved", () => {
    expect(banner().container).toBeEmptyDOMElement();
  });

  it("offers to resume at the saved step", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ step: 2, workspaceId: "w1" }));
    banner();
    expect(screen.getByText("Pick up where you left off — step 2 of 4")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/onboarding/client");
  });

  it("clamps a stored step beyond the last page", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ step: 9 }));
    banner();
    expect(screen.getByText(/step 4 of 4/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/onboarding/scan");
  });

  it("echoes the saved step in a decorative meter", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ step: 3 }));
    const { container } = banner();
    const meter = container.querySelector("ol[aria-hidden='true']");
    expect(meter?.children).toHaveLength(4);
  });

  it("dismisses the offer and forgets the saved run", () => {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ step: 2 }));
    const view = banner();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(view.container).toBeEmptyDOMElement();
    expect(loadProgress()).toBeNull();
  });
});
