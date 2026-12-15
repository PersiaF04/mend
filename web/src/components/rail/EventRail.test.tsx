import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EventRail } from "./EventRail.tsx";

class FakeES {
  static inst: FakeES;
  listeners = new Map<string, (e: MessageEvent) => void>();
  close = vi.fn();
  addEventListener(t: string, fn: (e: MessageEvent) => void) { this.listeners.set(t, fn); }
  constructor() { FakeES.inst = this; }
  emit(type: string, data: unknown) { this.listeners.get(type)?.({ data: JSON.stringify(data) } as MessageEvent); }
}
vi.stubGlobal("EventSource", FakeES);

describe("EventRail", () => {
  it("shows the empty state then rows as atlas frames land", async () => {
    render(<EventRail />);
    expect(screen.getByText(/Waiting for the first write/)).toBeInTheDocument();
    FakeES.inst.emit("atlas", { coll: "incidents", op: "insert", id: "chg-1", at: "2026-12-15T14:02:11.000Z" });
    expect(await screen.findByText("incidents")).toBeInTheDocument();
    expect(screen.getByText("insert")).toBeInTheDocument();
  });

  it("dedupes repeat frames and closes the source on unmount", async () => {
    const { unmount } = render(<EventRail />);
    const f = { coll: "impacts", op: "insert", id: "imp-1", at: "2026-12-15T14:02:12.000Z" };
    FakeES.inst.emit("atlas", f);
    FakeES.inst.emit("atlas", f);
    expect(await screen.findAllByText("impacts")).toHaveLength(1);
    unmount();
    expect(FakeES.inst.close).toHaveBeenCalled();
  });
});
