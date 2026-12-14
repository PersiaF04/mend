import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Ship } from "./Ship.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Ship", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Ship /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Ship the change" })).toBeInTheDocument()
  });
});
