import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Map } from "./Map.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
vi.stubGlobal("EventSource", class { addEventListener() {} close() {} onopen = null; onerror = null; onmessage = null; });

describe("Map", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Map /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "See the fix Mend tested" })).toBeInTheDocument()
  });

  it("names what changed and watches the automations before the roll", () => {
    render(<MemoryRouter><Map /></MemoryRouter>);
    expect(screen.getByText(/Stripe shipped a change/)).toBeInTheDocument();
    expect(screen.getAllByText("Watching").length).toBeGreaterThan(0);
    expect(screen.getByText("Brontë Bakery")).toBeInTheDocument();
  });
});
