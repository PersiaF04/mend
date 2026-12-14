import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Approve } from "./Approve.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Approve", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Approve /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument()
  });
});
