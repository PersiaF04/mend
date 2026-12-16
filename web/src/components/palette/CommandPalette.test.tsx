import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView = vi.fn();

const Path = () => <output data-testid="path">{useLocation().pathname}</output>;
const at = () =>
  render(
    <MemoryRouter>
      <Path />
      <CommandPalette />
    </MemoryRouter>,
  );
/** Radix's dismissable layer listens on document, not window. */
const esc = () => fireEvent.keyDown(document, { key: "Escape" });
const gone = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("CommandPalette", () => {
  it("opens on K, lists pages, closes on Escape", async () => {
    at();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "k" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Workflows")).toBeInTheDocument();
    esc();
    await gone();
  });

  it("opens on Ctrl+K and ⌘K", async () => {
    at();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    esc();
    await gone();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    esc();
    await gone();
  });

  it("opens from the phone search button, and not while typing", async () => {
    at();
    fireEvent.click(screen.getByRole("button", { name: "Search Mend" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    esc();
    await gone();
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "k" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    input.remove();
  });

  it("filters items as you type", async () => {
    at();
    fireEvent.keyDown(window, { key: "k" });
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "demo" } });
    expect(await screen.findByText("Try the demo break")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Home")).not.toBeInTheDocument());
  });

  it("choosing a page navigates and closes", async () => {
    at();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.click(await screen.findByText("Workflows"));
    await gone();
    expect(screen.getByTestId("path")).toHaveTextContent("/workflows");
  });

  it('"Try the demo break" routes to /stage/break', async () => {
    at();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    fireEvent.click(await screen.findByText("Try the demo break"));
    await gone();
    expect(screen.getByTestId("path")).toHaveTextContent("/stage/break");
  });

  it("moves focus into the palette and back to the trigger on Escape", async () => {
    at();
    const trigger = screen.getByRole("button", { name: "Search Mend" });
    trigger.focus();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("combobox")).toHaveFocus();
    esc();
    await gone();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
