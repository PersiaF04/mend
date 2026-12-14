import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Break } from "./Break.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Break", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Break /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Approve fix" })).toBeInTheDocument()
  });
});
