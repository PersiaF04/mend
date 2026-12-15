import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Stage } from "./Stage.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
vi.stubGlobal("EventSource", class { addEventListener() {} close() {} });

describe("Stage", () => {
  it("opens idle: the canvas, the last good message, nothing faked", () => {
    render(<MemoryRouter><Stage /></MemoryRouter>);
    expect(screen.getByText(/Watching the renewal alerts/)).toBeInTheDocument();
    for (const n of ["Every minute", "Get renewals", "Compose alert", "Post renewal alert"]) expect(screen.getByText(n)).toBeInTheDocument();
    expect(screen.getByText(/Last good message/)).toBeInTheDocument();
    expect(screen.getByText(/Acme Gym/)).toBeInTheDocument();
    // no proof wall or approve QR until real events land
    expect(screen.getByText(/Waiting for the next run/)).toBeInTheDocument();
    expect(screen.queryByText(/Approve on your phone/)).not.toBeInTheDocument();
    // the milestone strip reads waiting until real events land
    for (const l of ["LIVE", "Break confirmed", "Next run", "Proof", "Patch published", "Verified"])
      expect(screen.getByText(l)).toBeInTheDocument();
    expect(screen.getByText(/Polling every 15s/)).toBeInTheDocument();
  });
});
