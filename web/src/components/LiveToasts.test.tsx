import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveToasts } from "./LiveToasts.tsx";

/** Same fake as useEvents.test.ts: emit() pushes an SSE frame into the hook. */
class FakeSource {
  static last: FakeSource;
  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
  constructor() {
    FakeSource.last = this;
  }
  addEventListener(type: string, fn: (e: MessageEvent) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  emit(type: string, data: unknown, id = "") {
    const e = new MessageEvent(type, { data: JSON.stringify(data), lastEventId: id });
    act(() => this.listeners[type]?.forEach((fn) => fn(e)));
  }
  close() {}
}

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LiveToasts />
    </MemoryRouter>,
  );

const impact = { client: "Acme Ltd", fieldPath: "invoice.subscription", workflowId: "wf-1" };
const flush = () => act(() => new Promise((r) => setTimeout(r, 20)));

describe("LiveToasts (#948)", () => {
  // sonner's toast store is global — drop every toast so tests don't leak.
  afterEach(() => {
    toast.dismiss();
    vi.unstubAllGlobals();
  });

  it("toasts 'Mend caught a break in <workflow>' on flagged, with a torn accent and a /map link", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    at("/workflows");
    FakeSource.last.emit("flagged", { stage: "flagged", collection: "impacts", doc: impact }, "t1");
    expect(await screen.findByText("Mend caught a break in Acme Ltd")).toBeInTheDocument();
    expect(screen.getByText("invoice.subscription")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
  });

  it("toasts 'Fix proven' on proved and 'Fix verified' on approved", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    at("/approvals");
    FakeSource.last.emit("proved", { stage: "proved", collection: "proofs", doc: { _id: "proof-1", fixId: "fix-1", workflowId: "wf-1" } }, "t2");
    FakeSource.last.emit("approved", { stage: "approved", collection: "approvals", doc: { fixId: "fix-1", proofId: "proof-1", decision: "approved" } }, "t3");
    expect(await screen.findByText("Fix proven, waiting for approval")).toBeInTheDocument();
    expect(await screen.findByText("Fix verified")).toBeInTheDocument();
  });

  it("shows nothing under /stage — the projector has its own story", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    at("/stage");
    FakeSource.last.emit("flagged", { stage: "flagged", collection: "impacts", doc: impact }, "t4");
    await flush();
    expect(screen.queryByText(/Mend caught a break/)).not.toBeInTheDocument();
  });

  it("keeps at most 3 visible toasts", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    const { container } = at("/workflows");
    for (let i = 0; i < 6; i++)
      FakeSource.last.emit("flagged", { stage: "flagged", collection: "impacts", doc: { ...impact, fieldPath: `f${i}` } }, `c${i}`);
    await flush();
    expect(container.querySelectorAll('[data-sonner-toast][data-visible="true"]')).toHaveLength(3);
    // And a replayed frame never toasts twice.
    FakeSource.last.emit("flagged", { stage: "flagged", collection: "impacts", doc: impact }, "c0");
    await flush();
    expect(container.querySelectorAll('[data-sonner-toast][data-visible="true"]')).toHaveLength(3);
  });

  it("enters on the motion kit's row clock, not sonner's own timing (#988)", async () => {
    vi.stubGlobal("EventSource", FakeSource);
    const { container } = at("/workflows");
    FakeSource.last.emit("flagged", { stage: "flagged", collection: "impacts", doc: impact }, "m1");
    await screen.findByText("Mend caught a break in Acme Ltd");
    // The toast carries the class the timing rule targets…
    expect(container.querySelector("[data-sonner-toast]")!.className).toContain("toast");
    // …and that rule moves only on tokens: --dur-row with --ease-out, like NewRow.
    const css = readFileSync(fileURLToPath(import.meta.url).replace(/\.test\.tsx$/, ".module.css"), "utf8");
    const rule = /\.toast\[data-sonner-toast\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/transition-duration:\s*var\(--dur-row\)/);
    expect(rule).toMatch(/transition-timing-function:\s*var\(--ease-out\)/);
  });
});
