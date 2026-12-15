import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StageBreak } from "./StageBreak.tsx";

class FakeES {
  static last: FakeES;
  listeners = new Map<string, (e: MessageEvent) => void>();
  onopen: (() => void) | null = null;
  constructor() { FakeES.last = this; }
  addEventListener(t: string, fn: (e: MessageEvent) => void) { this.listeners.set(t, fn); }
  emit(t: string, data?: unknown) { this.listeners.get(t)?.({ data: JSON.stringify(data ?? {}) } as MessageEvent); }
  close() {}
}

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><StageBreak /></MemoryRouter>);
const breakBtn = () => screen.getByRole("button", { name: /billing app names the customer/ });

beforeEach(() => {
  vi.stubGlobal("EventSource", FakeES);
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    url.includes("vendor/admin") ? new Response("{}", { status: 200 }) : new Response("{}", { status: 404 })));
});

describe("/stage/break", () => {
  it("shows the LIVE pill, the shortened intro and one filled button before the tap", () => {
    at("/stage/break?token=sekrit");
    expect(screen.getByText(/on the big screen/i)).toBeInTheDocument();
    expect(screen.getByText(/Rename one field in a fake vendor/)).toBeInTheDocument();
    expect(screen.getByText(/Demo vendor and demo Slack only/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /What is Mend/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    act(() => FakeES.last.onopen?.());
    expect(screen.getByText(/● LIVE/)).toBeInTheDocument();
  });

  it("posts the vendor toggle with the link's token and the judge's name, then starts the progress list", async () => {
    const vibe = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, vibrate: vibe });
    at("/stage/break?token=sekrit");
    fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: "Alex" } });
    fireEvent.click(breakBtn());
    expect(await screen.findByText("Field renamed.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/vendor/admin", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "x-vendor-admin-token": "sekrit" }),
      body: JSON.stringify({ version: "v2", by: "Alex" }),
    }));
    expect(vibe).toHaveBeenCalledWith(40);
    expect(screen.getByText(/✓ Sent/)).toBeInTheDocument();
    expect(screen.getByText(/◌ Waiting for approval/)).toBeInTheDocument();
  });

  it("ticks each line only on a real server event", async () => {
    at("/stage/break?token=sekrit");
    fireEvent.click(breakBtn());
    await screen.findByText("Field renamed.");
    expect(screen.getByText(/◌ On the big screen/)).toBeInTheDocument();
    act(() => FakeES.last.emit("break"));
    expect(screen.getByText(/✓ On the big screen/)).toBeInTheDocument();
    act(() => FakeES.last.emit("flagged"));
    expect(screen.getByText(/✓ Mend caught it/)).toBeInTheDocument();
    act(() => FakeES.last.emit("proved", { doc: { runs: Array(50).fill({}), failed: 0 } }));
    expect(screen.getByText(/✓ Fix proven on 50 real runs · 0 sent/)).toBeInTheDocument();
    act(() => FakeES.last.emit("approved", { doc: { decision: "approved" } }));
    expect(screen.getByText(/✓ Waiting for approval/)).toBeInTheDocument();
    expect(screen.getByText(/✓ Fixed/)).toBeInTheDocument();
  });

  it("settles into the ended state once the incident is verified", async () => {
    at("/stage/break?token=sekrit");
    fireEvent.click(breakBtn());
    await screen.findByText("Field renamed.");
    act(() => FakeES.last.emit("approved", { doc: { decision: "approved" } }));
    act(() => FakeES.last.emit("atlas", { coll: "incidents", op: "update" }));
    expect(await screen.findByText(/This demo ran at/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Here’s what happened/ })).toHaveAttribute("href", "/");
  });

  it("never shows progress until the server confirms — even with no token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    at("/stage/break");
    expect(screen.queryByText(/Not confirmed/)).not.toBeInTheDocument();
    expect(screen.queryByText(/✓ Sent/)).not.toBeInTheDocument();
    fireEvent.click(breakBtn());
    await screen.findByText("Not confirmed — use the backup phone.");
    expect(screen.queryByText("Field renamed.")).not.toBeInTheDocument();
  });
});
