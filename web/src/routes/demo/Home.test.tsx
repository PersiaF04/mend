import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Home } from "./Home.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Home", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "See the fix" })).toBeInTheDocument()
  });
});
