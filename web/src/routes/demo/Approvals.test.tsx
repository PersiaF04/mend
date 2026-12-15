import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Approvals } from "./Approvals.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Approvals", () => {
  it("renders the pending card with its approve action on fixture fallback", () => {
    render(<MemoryRouter><Approvals /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByText(/Unpaid invoice reminders/)).toBeInTheDocument();
  });
});
