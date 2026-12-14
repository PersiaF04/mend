import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { App } from "./App.tsx";

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe("the app shell", () => {
  it("shows the Mend logo and product nav on every route", () => {
    at("/clients");
    expect(screen.getByRole("link", { name: "Mend" })).toBeInTheDocument();
    for (const name of ["Clients", "Connections", "Activity", "Members"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });

  it("renders the placeholder for a product route not yet built", () => {
    at("/sign-in");
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("answers unknown routes with a plain not-found", () => {
    at("/nowhere");
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
