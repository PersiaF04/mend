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

  it("keeps the jargon behind a Details control (was web/break.html's check)", () => {
    const { container } = render(<MemoryRouter><Break /></MemoryRouter>);
    const details = container.querySelector("details");
    expect(details?.querySelector("summary")?.textContent).toBe("Details");
    expect(details?.textContent).toContain("subscription_details");
  });
});
