import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ClientList, Clients } from "./clients.tsx";

afterEach(cleanup); // vitest globals are off, so RTL's auto-cleanup doesn't run

const at = (ui: ReactElement, path = "/clients") => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

describe("clients", () => {
  it("lists the fixture clients with their workflow counts", () => {
    at(<Clients />);
    for (const name of ["Acme Gym", "Bloom Dental", "Kite SaaS"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getAllByText(/1 automation broke — the other 2 ran fine/)).toHaveLength(3);
  });

  it("shows the empty state when the fixture list is filtered empty", () => {
    at(<ClientList clients={[]} workflows={[]} />);
    expect(screen.getByText(/No clients yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "add your first client" })).toHaveAttribute("href", "/onboarding/client");
  });

  it("opens a client's detail when its card is clicked", () => {
    at(<Clients />);
    fireEvent.click(screen.getByRole("link", { name: /Acme Gym/ }));
    expect(screen.getByRole("heading", { name: "Acme Gym" })).toBeInTheDocument();
    expect(screen.getByText(/sam@acmegym\.co/)).toBeInTheDocument();
    expect(screen.getByText("Sends the invoice when a job is marked done")).toBeInTheDocument();
  });

  it("shows the broken message and the fix on the detail view", () => {
    at(<Clients />, "/clients?id=cl-acme");
    expect(screen.getByText(/Invoice total:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the fix" })).toBeInTheDocument();
    expect(screen.getByText("90-day reliability")).toBeInTheDocument();
  });
});
