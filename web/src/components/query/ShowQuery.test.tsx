import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShowQuery } from "./ShowQuery.tsx";

const mem = {
  incidentId: "chg-1", method: "rankFusion" as const,
  note: "Fused on Atlas by $rankFusion.",
  pipelines: { rankFusion: [{ $rankFusion: {} }, { $limit: 5 }] },
  top: [{ fixId: "fix-1", workflowId: "wf-1", summary: "Read invoice.parent…", score: 0.0325, label: "lexical #1 · semantic #2 → fused #1" }],
  matchedFix: { fixId: "fix-1" },
};

afterEach(() => vi.unstubAllGlobals());

describe("ShowQuery", () => {
  it("fetches memory on open and renders the real pipeline + scores", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200, ok: true, json: async () => mem })));
    render(<ShowQuery incidentId="chg-1" />);
    await userEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(fetch).toHaveBeenCalledWith("/api/incidents/chg-1/memory", expect.anything());
    expect(await screen.findByTestId("pipeline")).toHaveTextContent("$rankFusion");
    expect(screen.getByText("0.0325")).toBeInTheDocument();
    expect(screen.getByText(/fused #1/)).toBeInTheDocument();
  });

  it("says nothing is recorded on 404 and falls back to the fixture on failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 404, ok: false })));
    const { unmount } = render(<ShowQuery incidentId="chg-9" />);
    await userEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(await screen.findByText(/No match recorded/)).toBeInTheDocument();
    unmount();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    render(<ShowQuery incidentId="chg-1" fixture={mem} />);
    await userEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(await screen.findByTestId("pipeline")).toBeInTheDocument();
  });
});
