import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StageBreak } from "./StageBreak.tsx";

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><StageBreak /></MemoryRouter>);

describe("/stage/break", () => {
  it("posts the rename to the vendor admin toggle with the link's token", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    at("/stage/break?token=sekrit");
    fireEvent.click(screen.getByRole("button", { name: /renewal_date/ }));
    await screen.findByText("Done. Watch the screen.");
    expect(f).toHaveBeenCalledWith("/api/vendor/admin", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "x-vendor-admin-token": "sekrit" }),
      body: JSON.stringify({ version: "v2" }),
    }));
  });

  it("says the link needs its token when there is none", () => {
    at("/stage/break");
    expect(screen.getByText(/doesn't open the switch/)).toBeInTheDocument();
  });

  it("shows the honest error on a bad token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    at("/stage/break?token=wrong");
    fireEvent.click(screen.getByRole("button", { name: /renewal_date/ }));
    await screen.findByText(/doesn't open the switch/);
  });
});
