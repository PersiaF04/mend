import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../App.tsx";

const signedIn = () =>
  vi.stubGlobal("fetch", (url: RequestInfo | URL) =>
    String(url) === "/api/me"
      ? Promise.resolve(new Response(JSON.stringify({ user: { login: "moss" }, workspace: null, workspaces: [] })))
      : Promise.reject(new Error("no api")));

const at = (path: string) =>
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
// The bottom tab bar shares the label — [0] is the top bar's nav.
const topNav = async () => (await screen.findAllByRole("navigation", { name: "Product" }))[0];

describe("app shell transitions (#937)", () => {
  it("marks the active tab aria-current and slides the indicator to it", async () => {
    signedIn();
    at("/clients");
    const nav = await topNav();
    const connections = within(nav).getByRole("link", { name: "Connections" });
    const clients = within(nav).getByRole("link", { name: "Clients" });
    expect(clients).toHaveAttribute("aria-current", "page");
    expect(nav.querySelector("[data-on]")).toBeInTheDocument();
    fireEvent.click(connections);
    expect(connections).toHaveAttribute("aria-current", "page");
    expect(clients).not.toHaveAttribute("aria-current");
  });

  it("fades the outgoing view out inert while the new one rises in", async () => {
    signedIn();
    const { container } = at("/clients");
    fireEvent.click(within(await topNav()).getByRole("link", { name: "Connections" }));
    const out = container.querySelector('[data-view="out"]')!;
    expect(out).toBeInTheDocument();
    expect(out).toHaveAttribute("inert");
    expect(container.querySelector('[data-view="in"]')).toBeInTheDocument();
    fireEvent.animationEnd(out); // once the fade ends, the old view unmounts
    expect(container.querySelector('[data-view="out"]')).not.toBeInTheDocument();
    expect(container.querySelectorAll("[data-view]")).toHaveLength(1);
  });
});
