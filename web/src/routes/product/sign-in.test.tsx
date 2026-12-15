import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SignIn } from "./sign-in.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderSignIn = (at = "/sign-in") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/" element={<p>Home</p>} />
        <Route path="/clients" element={<p>Clients</p>} />
        <Route path="/onboarding/workspace" element={<p>Workspace onboarding</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("the sign-in page", () => {
  it("shows the headline in plain words", () => {
    renderSignIn();
    expect(
      screen.getByRole("heading", {
        name: "See which client workflows a vendor change will break — before it breaks",
      }),
    ).toBeInTheDocument();
  });

  it("says plainly when GitHub sign-in came back refused (?error=github)", () => {
    renderSignIn("/sign-in?error=github");
    expect(screen.getByRole("alert")).toHaveTextContent("GitHub sign-in didn't finish");
  });

  it("signs in to the demo workspace and lands on home, or on ?next (#640)", async () => {
    const fetcher = vi.fn(async () => new Response('{"workspace":{"_id":"ws-northlight"}}'));
    vi.stubGlobal("fetch", fetcher);
    renderSignIn();
    fireEvent.click(screen.getByRole("button", { name: "Try the demo workspace" }));
    expect(await screen.findByText("Home")).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith("/api/auth/demo", expect.objectContaining({ method: "POST" }));
    cleanup();
    renderSignIn("/sign-in?next=/clients");
    fireEvent.click(screen.getByRole("button", { name: "Try the demo workspace" }));
    expect(await screen.findByText("Clients")).toBeInTheDocument();
  });

  it("has one primary button; an unreachable API gets a designed alert and the walk-through (#830)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { container } = renderSignIn();
    const primary = screen.getByRole("button", { name: "Try the demo workspace" });
    expect(container.querySelectorAll('[class*="primary"]')).toHaveLength(1);
    fireEvent.click(primary);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Can't reach Mend");
    fireEvent.click(screen.getByRole("link", { name: "Take the walk-through instead" }));
    expect(await screen.findByText("Workspace onboarding")).toBeInTheDocument();
  });

  it("says when the demo workspace refuses, and stays on sign-in (#830)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    renderSignIn();
    fireEvent.click(screen.getByRole("button", { name: "Try the demo workspace" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The demo workspace wouldn't open");
    expect(screen.getByRole("button", { name: "Try the demo workspace" })).toBeEnabled();
  });

  it("shows the waiting state while the demo workspace opens (#830)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    renderSignIn();
    fireEvent.click(screen.getByRole("button", { name: "Try the demo workspace" }));
    expect(await screen.findByRole("button", { name: "Opening the demo workspace…" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Seeding a fresh demo workspace");
  });

  it("links to the real GitHub auth path as the secondary action", () => {
    renderSignIn();
    const link = screen.getByRole("link", { name: "Sign in with GitHub" });
    expect(link).toHaveAttribute("href", "/api/auth/github/start");
    expect(link.className).not.toContain("primary");
  });
});
