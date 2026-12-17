import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Vendors } from "./Vendors.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
// NumberFlow is a custom element jsdom never upgrades — render the value plainly.
vi.mock("@number-flow/react", () => ({ default: ({ value }: { value: number }) => <span data-testid="number-flow">{value}</span> }));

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

  it("links a change that matches workspace impacts to the at-risk workflows", async () => {
    render(<MemoryRouter><Vendors /></MemoryRouter>);
    // The Stripe fixture entry carries demoChange._id; the fixture impacts name 7 workflows.
    const link = await screen.findByRole("link", { name: "7 automations would break" });
    expect(link).toHaveAttribute("href", "/workflows?risk=1");
    expect(screen.queryByRole("link", { name: /1 automation would break/ })).not.toBeInTheDocument();
  });

  it("rolls the would-break count with CountUp and staggers the rows down the calendar (#988)", async () => {
    const { container } = render(<MemoryRouter><Vendors /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: "7 automations would break" });
    expect(link.querySelector("[data-testid='number-flow']")).toHaveTextContent("7");
    const rows = [...container.querySelectorAll<HTMLElement>("li")];
    for (const r of rows) expect(r.className).toContain("staggerItem");
    expect(rows.map((r) => r.style.animationDelay)).toEqual(["0ms", "20ms", "40ms"]);
  });
});
