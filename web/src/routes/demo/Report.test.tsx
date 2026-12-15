import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Report } from "./Report.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Report", () => {
  it("renders the fixture month report with stats and proven fixes", () => {
    render(<MemoryRouter><Report /></MemoryRouter>);
    expect(screen.getByText(/Acme Ltd — 2026-12/)).toBeInTheDocument();
    expect(screen.getByText(/50\/50 right/)).toBeInTheDocument();
  });
});
