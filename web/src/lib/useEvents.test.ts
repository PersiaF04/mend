import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEvents, useLive } from "./useEvents.ts";

class FakeSource {
  static CLOSED = 2;
  static last: FakeSource;
  readyState = 0;
  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (e: MessageEvent) => void;
  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
  closed = false;
  url: string;
  init?: EventSourceInit;
  constructor(url: string, init?: EventSourceInit) {
    this.url = url;
    this.init = init;
    FakeSource.last = this;
  }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  emit(type: string, data: unknown, id = "") {
    const e = new MessageEvent(type, { data: JSON.stringify(data), lastEventId: id });
    act(() => this.listeners[type]?.forEach((fn) => fn(e)));
  }
  close() {
    this.closed = true;
  }
}

describe("useEvents (#455)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("subscribes with credentials, goes live on ready, keeps bounded newest-first history", () => {
    vi.stubGlobal("EventSource", FakeSource);
    const view = renderHook(() => useEvents(2));
    const src = FakeSource.last;
    expect(src.url).toBe("/api/events");
    expect(src.init).toEqual({ withCredentials: true });
    expect(view.result.current.state).toBe("connecting");
    src.emit("ready", {});
    expect(view.result.current.state).toBe("live");
    src.emit("flagged", { stage: "flagged", collection: "impacts", doc: 1 }, "t1");
    src.emit("matched", { stage: "matched", collection: "matches", doc: 2 }, "t2");
    src.emit("matched", { stage: "matched", collection: "matches", doc: 2 }, "t2"); // replayed on resume
    src.emit("proved", { stage: "proved", collection: "proofs", doc: 3 }, "t3");
    expect(view.result.current.events.map((e) => e.id)).toEqual(["t3", "t2"]);
    expect(view.result.current.lastEventId).toBe("t3");
    view.unmount();
    expect(src.closed).toBe(true);
  });

  it("reports reconnecting while EventSource retries, and closed when refused", () => {
    vi.stubGlobal("EventSource", FakeSource);
    const view = renderHook(() => useEvents());
    const src = FakeSource.last;
    act(() => src.onerror?.());
    expect(view.result.current.state).toBe("reconnecting");
    src.readyState = FakeSource.CLOSED;
    act(() => src.onerror?.());
    expect(view.result.current.state).toBe("closed");
  });

  it("useLive reloads on every stage frame", () => {
    vi.stubGlobal("EventSource", FakeSource);
    const reload = vi.fn();
    renderHook(() => useLive(reload));
    FakeSource.last.emit("approved", { stage: "approved", collection: "approvals", doc: {} }, "a");
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
