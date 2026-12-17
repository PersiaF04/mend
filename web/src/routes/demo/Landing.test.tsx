import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Landing } from "./Landing.tsx";

// The real NumberFlow is a web component jsdom can't run; the value is what matters here.
vi.mock("@number-flow/react", () => ({ default: ({ value }: { value: number }) => <span>{value}</span> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={["/welcome"]}>
      <Routes>
        <Route path="/welcome" element={<Landing />} />
        <Route path="/" element={<p>Home</p>} />
        <Route path="/onboarding/workspace" element={<p>Workspace onboarding</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("the signed-out landing", () => {
  it("Try the demo signs in to the demo workspace and lands on home", async () => {
    const fetcher = vi.fn(async () => new Response('{"workspace":{"_id":"ws-northlight"}}'));
    vi.stubGlobal("fetch", fetcher);
    renderLanding();
    fireEvent.click(screen.getByRole("button", { name: "or try the demo" }));
    expect(await screen.findByText("Home")).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith("/api/auth/demo", expect.objectContaining({ method: "POST" }));
  });

  it("falls back to onboarding when the demo sign-in fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    renderLanding();
    fireEvent.click(screen.getByRole("button", { name: "or try the demo" }));
    expect(await screen.findByText("Workspace onboarding")).toBeInTheDocument();
  });

  it("floats the real incident window over the strands: report vs message, cause, proof, approve", () => {
    renderLanding();
    const win = screen.getByRole("img", { name: /Send invoice workflow for Acme Ltd/ });
    expect(win).toHaveTextContent(/✓ Success/);
    expect(win).toHaveTextContent(/Renewal due: undefined/);
    expect(win).toHaveTextContent(/invoice\.parent\.subscription_details\.subscription/);
    expect(win).toHaveTextContent(/50 \/ 50 past runs pass/);
    expect(within(win).getByRole("link", { name: "Approve fix" })).toHaveAttribute("href", "/approve");
  });

  /** Records stage frames so the test can push them through Landing's useEvents. */
  const stubEvents = () => {
    const listeners = new Map<string, (e: MessageEvent) => void>();
    class FakeES {
      addEventListener = (t: string, f: (e: MessageEvent) => void) => listeners.set(t, f);
      close = vi.fn();
      readyState = 1;
    }
    vi.stubGlobal("EventSource", FakeES);
    return (stage: string, doc: unknown) =>
      act(() => listeners.get(stage)?.({ data: JSON.stringify({ stage, collection: "x", doc }) } as MessageEvent));
  };

  it("a flagged frame flips the counter line to the broken-run count", () => {
    const push = stubEvents();
    renderLanding();
    push("flagged", { fieldPath: "renewal.customer_name" });
    expect(screen.getByText(/Broken runs caught:/)).toBeInTheDocument();
  });

  it("an approved frame straightens the window to Fixed · approved", () => {
    const push = stubEvents();
    renderLanding();
    push("flagged", {});
    push("approved", { decision: "approved" });
    const win = screen.getByRole("img", { name: /Send invoice workflow for Acme Ltd/ });
    expect(within(win).getByText("Fixed · approved")).toBeInTheDocument();
    expect(screen.getByText(/past runs pass · fix approved/)).toBeInTheDocument();
  });

  it("closes with the v3 footer band (#943)", () => {
    renderLanding();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "mend" })).toHaveAttribute("href", "/");
    expect(within(footer).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  });
});
