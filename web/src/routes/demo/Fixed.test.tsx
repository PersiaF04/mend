import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Fixed } from "./Fixed.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Fixed", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Fixed /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Back home" })).toBeInTheDocument()
  });
});
