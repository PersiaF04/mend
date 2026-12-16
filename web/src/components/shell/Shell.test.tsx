import { readFileSync } from "node:fs";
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
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("app shell transitions (#937)", () => {
  it("marks the active tab aria-current and slides the indicator to it", async () => {
    signedIn();
    at("/clients");
    const [top, bottom] = await screen.findAllByRole("navigation", { name: "Product" });
    const connections = within(top).getByRole("link", { name: "Connections" });
    const clients = within(top).getByRole("link", { name: "Clients" });
    expect(clients).toHaveAttribute("aria-current", "page");
    expect(top.querySelector("[data-on]")).toBeInTheDocument();
    expect(bottom.querySelector("[data-on]")).toBeInTheDocument(); // phone tab bar
    fireEvent.click(connections);
    expect(connections).toHaveAttribute("aria-current", "page");
    expect(clients).not.toHaveAttribute("aria-current");
  });

  it("fades the outgoing view out inert while the new one rises in", async () => {
    signedIn();
    const { container } = at("/clients");
    const [top] = await screen.findAllByRole("navigation", { name: "Product" });
    fireEvent.click(within(top).getByRole("link", { name: "Connections" }));
    const out = container.querySelector('[data-view="out"]')!;
    expect(out).toBeInTheDocument();
    expect(out).toHaveAttribute("inert");
    expect(container.querySelector('[data-view="in"]')).toBeInTheDocument();
    fireEvent.animationEnd(out); // once the 120ms fade ends, the old view unmounts
    expect(container.querySelector('[data-view="out"]')).not.toBeInTheDocument();
    expect(container.querySelectorAll("[data-view]")).toHaveLength(1);
  });

  it("scrolls to top on a new route and restores the saved position on back", () => {
    // jsdom can't scroll — pin the wiring; the Playwright strip proves the pixels.
    expect(read("../../App.tsx")).toContain("<RouteScroll");
    expect(read("./Shell.tsx")).toMatch(/action === "POP" \? \(positions\.current\.get/);
    expect(read("./shell.module.css")).toMatch(/\.viewOut\s*{[^}]*calc\(var\(--dur-route\) \/ 2\)/);
  });

  it("gives the phone tab bar an indicator and an eased tab colour", () => {
    const phone = read("./shell.module.css").split("@media (max-width: 900px)")[1] ?? "";
    expect(phone).toMatch(/\.tabInd\s*{[^}]*top:\s*-1px/);
    expect(phone).toMatch(/\.tab\s*{[^}]*transition:[^}]*var\(--dur-route\)/);
  });
});

describe("landing trial v3 chrome (#943)", () => {
  it("pins the 84px tinted band, full-bleed public padding and 64px phone navbar", () => {
    const css = read("./shell.module.css");
    const tokens = read("../../styles/tokens.css");
    expect(tokens).toContain("--band: oklch(94.5% .022 278)");
    expect(tokens).toContain("--band-rule: oklch(89% .02 278)");
    expect(css).toMatch(/\.topbar\s*{[^}]*padding:\s*20px 48px[^}]*background:\s*var\(--band\)/);
    expect(css).toMatch(/\.topbarPublic\s*{[^}]*max\(24px, calc\(\(100vw - 78rem\) \/ 2 \+ 24px\)\)/);
    expect(css).toMatch(/@media \(max-width: 900px\)[\s\S]*\.topbar\s*{[^}]*padding:\s*10px 16px/);
  });
});
