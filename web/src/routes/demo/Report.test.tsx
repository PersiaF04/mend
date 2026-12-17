import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Report } from "./Report.tsx";

// NumberFlow is a custom element jsdom never upgrades — render the value plainly.
vi.mock("@number-flow/react", () => ({ default: ({ value }: { value: number }) => <span data-testid="number-flow">{value}</span> }));

const offline = () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("Report", () => {
  it("renders the fixture month report with stats and proven fixes", () => {
    offline();
    render(<MemoryRouter><Report /></MemoryRouter>);
    expect(screen.getByText(/Acme Ltd — 2026-12/)).toBeInTheDocument();
    expect(screen.getByText(/50\/50 right/)).toBeInTheDocument();
  });

  it("rolls each stat with CountUp and staggers the tiles then the fixes (#988)", () => {
    offline();
    const { container } = render(<MemoryRouter><Report /></MemoryRouter>);
    expect(screen.getAllByTestId("number-flow").map((n) => n.textContent)).toEqual(["3", "148", "1", "0", "0", "0"]);
    const risers = [...container.querySelectorAll<HTMLElement>("[class*='staggerItem']")];
    expect(risers).toHaveLength(8); // six stat tiles + two proven fixes
    expect(risers.map((r) => r.style.animationDelay)).toEqual(["0ms", "20ms", "40ms", "60ms", "80ms", "100ms", "120ms", "140ms"]);
    expect(risers[6]).toHaveAttribute("role", "row");
  });

  it("prints the stats as plain numbers under reduced motion (#988)", () => {
    offline();
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    try {
      render(<MemoryRouter><Report /></MemoryRouter>);
      expect(screen.queryByTestId("number-flow")).toBeNull();
      expect(screen.getByText("148")).toBeInTheDocument();
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it("asks the API for the ?id= client's report (#880)", async () => {
    const fetchMock = offline();
    render(<MemoryRouter initialEntries={["/report?id=cl-bloom"]}><Report /></MemoryRouter>);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/clients/cl-bloom/report", expect.objectContaining({ method: "GET" })));
  });

  it("defaults to the first client when the URL names none (#880)", async () => {
    const fetchMock = offline();
    render(<MemoryRouter><Report /></MemoryRouter>);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/clients/cl-acme/report", expect.anything()));
  });
});
