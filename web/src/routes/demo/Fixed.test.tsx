import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Fixed } from "./Fixed.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Fixed", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Fixed /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Back home" })).toBeInTheDocument()
  });

  it("shows honest fixture stats — never 'all healthy' while the fixture has broken runs", async () => {
    render(<MemoryRouter><Fixed /></MemoryRouter>);
    // demoWatch fixture: healthy 1, broken 7 of 8 — the old copy claimed all 12 were healthy.
    expect(screen.getByText(/1 of 8 automations healthy — 7 still broken/)).toBeInTheDocument();
    expect(screen.getByText(/Mend fixed \d+ · You fixed 0/)).toBeInTheDocument();
    // The label only lands once the unreachable API settles the page on fixtures.
    expect((await screen.findAllByText("Example data")).length).toBeGreaterThan(0);
  });

  it("renders no Undo button for a person's approval — no endpoint serves it", () => {
    render(<MemoryRouter><Fixed /></MemoryRouter>);
    // demoApproval is channel "app"; /api/autofix/:id/undo would 404, so the button must not render.
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
    expect(screen.getByText(/no roll-back to call/)).toBeInTheDocument();
  });
});
