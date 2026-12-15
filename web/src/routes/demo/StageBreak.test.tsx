import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StageBreak } from "./StageBreak.tsx";

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><StageBreak /></MemoryRouter>);

describe("/stage/break", () => {
  it("posts the vendor toggle with the link's token and the judge's name", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    const vibe = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, vibrate: vibe });
    at("/stage/break?token=sekrit");
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Alex" } });
    fireEvent.click(screen.getByRole("button", { name: /billing app names the customer/ }));
    expect(await screen.findByText("Field renamed ✓")).toBeInTheDocument();
    expect(screen.getByText("customer_name")).toBeInTheDocument();
    expect(f).toHaveBeenCalledWith("/api/vendor/admin", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "x-vendor-admin-token": "sekrit" }),
      body: JSON.stringify({ version: "v2", by: "Alex" }),
    }));
    expect(vibe).toHaveBeenCalledWith(40);
  });

  it("disables the button and says Sending while the post is in flight", async () => {
    let resolve: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((res) => { resolve = res; })));
    at("/stage/break?token=sekrit");
    const btn = screen.getByRole("button", { name: /billing app names the customer/ });
    fireEvent.click(btn);
    expect(await screen.findByRole("button", { name: "Sending…" })).toBeDisabled();
    resolve(new Response("{}", { status: 200 }));
    await screen.findByText("Field renamed ✓");
  });

  it("never shows a tick until the server confirms — even with no token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    at("/stage/break");
    expect(screen.queryByText(/Not confirmed/)).not.toBeInTheDocument();
    expect(screen.queryByText("Field renamed ✓")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /billing app names the customer/ }));
    await screen.findByText("Not confirmed — use the backup phone.");
    expect(screen.queryByText("Field renamed ✓")).not.toBeInTheDocument();
  });

  it("shows the failure line on a bad token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    at("/stage/break?token=wrong");
    fireEvent.click(screen.getByRole("button", { name: /billing app names the customer/ }));
    await screen.findByText("Not confirmed — use the backup phone.");
  });
});
