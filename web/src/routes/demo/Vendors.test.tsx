import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Vendors } from "./Vendors.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("/vendors", () => {
  it("groups upcoming changes by day with a plain-word severity", async () => {
    render(<MemoryRouter><Vendors /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: /What's changing on your vendors/ })).toBeInTheDocument();
    expect(screen.getByText("Stripe")).toBeInTheDocument();
    expect(screen.getByText("Could break")).toBeInTheDocument();
    expect(screen.getByText("Watch")).toBeInTheDocument();
    expect(screen.getByText("Fine")).toBeInTheDocument();
    expect(await screen.findByText(/Example data/)).toBeInTheDocument();
  });
});
