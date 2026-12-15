import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const at = () => render(<MemoryRouter><CommandPalette /></MemoryRouter>);

describe("CommandPalette", () => {
  it("opens on K, lists pages, closes on Escape", () => {
    at();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "k" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Workflows")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens from the phone search button, and not while typing", () => {
    at();
    fireEvent.click(screen.getByRole("button", { name: "Search Mend" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "k" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
