import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";

const signedIn = () =>
  vi.stubGlobal("fetch", (url: RequestInfo | URL) =>
    String(url) === "/api/me"
      ? Promise.resolve(new Response(JSON.stringify({ user: { login: "moss" }, workspace: null, workspaces: [] })))
      : Promise.reject(new Error("no api")));

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe("the app shell", () => {
  it("shows the Mend logo and product nav on every route", async () => {
    signedIn();
    at("/clients");
    await screen.findAllByRole("link", { name: "Clients" });
    expect(screen.getByRole("link", { name: "Mend home" })).toBeInTheDocument();
    for (const name of ["Clients", "Connections", "Activity", "Settings"])
      expect(screen.getAllByRole("link", { name }).length).toBeGreaterThan(0);
  });

  it("shows a signed-out visitor only the logo and a sign-in link (#687)", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("signed out")));
    at("/clients");
    expect(screen.getByRole("link", { name: "Mend home" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Clients" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /account/i })).not.toBeInTheDocument();
  });

  it("renders the placeholder for a product route not yet built", () => {
    at("/sign-in");
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("answers unknown routes with a plain not-found", () => {
    at("/nowhere");
    expect(screen.getByRole("heading", { name: "That page isn't here" })).toBeInTheDocument();
  });
});
