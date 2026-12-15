import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Connections } from "./connections.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

const page = () =>
  render(
    <MemoryRouter>
      <Connections />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the connections list", () => {
  it("renders the words for all three statuses — colour is never the only signal", () => {
    page();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("Error — test again")).toBeInTheDocument();
    expect(screen.getByText("Not tested yet")).toBeInTheDocument();
  });

  it("shows a platform mark on every row and flags fixture data honestly", async () => {
    const { container } = page();
    expect(container.querySelectorAll("[class*='mark_']")).toHaveLength(3);
    // while the API is still being probed the rows are placeholders, not yet "Example data"
    expect(screen.getByText("Checking your workspace…")).toBeInTheDocument();
    expect(screen.queryByText(/Example data/)).toBeNull();
    expect(await screen.findByText(/Example data/)).toBeInTheDocument();
    expect(screen.queryByText("Checking your workspace…")).toBeNull();
  });

  it("runs a test on a row and flips its status to Connected", () => {
    vi.useFakeTimers();
    page();
    const row = screen.getByText("Not tested yet").closest("li");
    expect(row).not.toBeNull();
    const button = within(row as HTMLElement).getByRole("button", { name: "Test connection" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Testing…");
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(within(row as HTMLElement).getByText("Connected")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole("button", { name: "Re-test" })).toBeEnabled();
  });

  it("shows only the last four characters of each key, masked", () => {
    const { container } = page();
    const keyLines = screen.getAllByText(/^Key ending •••• \w{4}$/);
    expect(keyLines).toHaveLength(3);
    for (const tail of ["1a2b", "9f3d", "77ee"])
      expect(screen.getByText(`Key ending •••• ${tail}`)).toBeInTheDocument();
    // nothing longer than the tail ever renders after the mask
    expect(screen.queryByText(/•••• \w{5}/)).toBeNull();
    expect(container.textContent).not.toMatch(/sk[-_]|api[_-]?key/i);
  });
});

describe("a brand-new workspace (#258)", () => {
  // the list tests above rely on the API being unreachable — restore that stub
  afterEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("shows the new-workspace steps when the API returns no connections", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([]))));
    page();
    expect(await screen.findByRole("heading", { name: "Nothing here yet" })).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual(["Add a client", "Connect a platform", "Run your first scan"]);
    expect(screen.queryByRole("heading", { name: "Connections" })).toBeNull();
    expect(screen.queryByText(/Example data/)).toBeNull();
  });
});
