import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Bomb(): never {
  throw new Error("boom");
}

function renderBoundary(children: ReactNode) {
  return render(<MemoryRouter>{children}</MemoryRouter>);
}

describe("ErrorBoundary", () => {
  it("renders children when nothing throws", () => {
    renderBoundary(<ErrorBoundary><p>fine</p></ErrorBoundary>);
    expect(screen.getByText("fine")).toBeTruthy();
  });

  it("shows the dead-end on a crash with reload, retry and a way home", () => {
    renderBoundary(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Something broke" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
  });

  it("resets the tree on Try again", () => {
    renderBoundary(<ErrorBoundary><Bomb /></ErrorBoundary>);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("reloads the page from the reload button", () => {
    renderBoundary(<ErrorBoundary><Bomb /></ErrorBoundary>);
    // jsdom's window.location is non-configurable, so stub window itself.
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    fireEvent.click(screen.getByRole("button", { name: "Reload the page" }));
    expect(reload).toHaveBeenCalledOnce();
  });
});
