import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Map } from "./Map.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Map", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Map /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "See the fix Mend tested" })).toBeInTheDocument()
  });

  it("lights exactly the 7 affected automations (was web/map.html's check)", () => {
    render(<MemoryRouter><Map /></MemoryRouter>);
    expect(screen.getAllByText("Will break")).toHaveLength(7);
  });
});
