import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Stage } from "./Stage.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
vi.stubGlobal("EventSource", class { addEventListener() {} close() {} });

describe("Stage", () => {
  it("opens idle: the canvas, the last good message, nothing faked", () => {
    render(<MemoryRouter><Stage /></MemoryRouter>);
    for (const n of ["Every minute", "Get renewals", "Compose alert", "Post renewal alert"]) expect(screen.getByText(n)).toBeInTheDocument();
    expect(screen.getByText(/Last good message/)).toBeInTheDocument();
    expect(screen.getByText(/Acme Gym/)).toBeInTheDocument();
    // no proof wall or approve QR until real events land
    expect(screen.getByText(/Waiting for the next run/)).toBeInTheDocument();
    expect(screen.queryByText(/Approve on your phone/)).not.toBeInTheDocument();
    // hero reads the watching word-state (#800); markers carry the 8 steps
    expect(screen.getByText("Watching")).toBeInTheDocument();
    expect(screen.getByText(/Updated \d+s ago/)).toBeInTheDocument();
    expect(screen.getByText("Break confirmed")).toBeInTheDocument();
    expect(screen.queryByText("Patch published")).not.toBeInTheDocument();
    expect(screen.getByText(/Polling every 15s|Connecting/)).toBeInTheDocument();
  });
});
