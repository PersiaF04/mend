import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Report } from "./Report.tsx";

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
