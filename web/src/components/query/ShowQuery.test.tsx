import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShowQuery, type Memory } from "./ShowQuery.tsx";

const mem: Memory = {
  incidentId: "chg-1", method: "rankFusion" as const,
  note: "Fused on Atlas by $rankFusion.",
  pipelines: { rankFusion: [{ $rankFusion: {} }, { $limit: 5 }] },
  vectorSearch: { filter: { $and: [
    { approved: { $eq: true } }, { rolledBack: { $eq: false } },
    { workspaceId: { $eq: "ws-northlight" } }, { vendor: { $eq: "mend-demo-vendor" } },
  ] } },
  top: [
    { fixId: "fix-1", workflowId: "wf-1", summary: "Read invoice.parent…", score: 0.0325, label: "lexical #1 · semantic #2 → fused #1",
      pipelines: [{ pipeline: "lexical", rank: 1, contribution: 0.02 }, { pipeline: "semantic", rank: 2, contribution: 0.0125 }],
      proof: { proofId: "proof-1", passed: 50, total: 50, label: "50/50", href: "/api/proofs/proof-1" } },
    { fixId: "fix-2", workflowId: "wf-2", summary: "Post to Slack…", score: 0.021, label: "semantic #1 → fused #2",
      pipelines: [{ pipeline: "semantic", rank: 1, contribution: 0.021 }], proof: null },
  ],
  excluded: { fixId: "fix-old", summary: "Rename field…", vendor: "stripe", reason: "another vendor" },
  kinds: [
    { kind: "episodic", label: "What happened", collection: "failures", id: "f-1", detail: "The run posted a missing value." },
    { kind: "procedural", label: "How to fix it", collection: "fixes", id: "fix-1", detail: "Map customer.display_name.", status: "awaiting approval" },
  ],
  matchedFix: { fixId: "fix-1" },
};

afterEach(() => vi.unstubAllGlobals());

describe("ShowQuery", () => {
  it("fetches memory on open and renders the real pipeline + scores", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200, ok: true, json: async () => mem })));
    render(<ShowQuery incidentId="chg-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(fetch).toHaveBeenCalledWith("/api/incidents/chg-1/memory", expect.anything());
    expect(await screen.findByTestId("pipeline")).toHaveTextContent("$rankFusion");
    expect(screen.getByText("0.0325")).toBeInTheDocument();
    expect(screen.getByText(/fused #1/)).toBeInTheDocument();
  });

  it("renders chips, both lists, the excluded candidate, receipts and kinds (#707)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200, ok: true, json: async () => mem })));
    render(<ShowQuery incidentId="chg-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Show query/ }));
    await screen.findByTestId("pipeline");
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Vendor: mend-demo-vendor")).toBeInTheDocument();
    expect(screen.getAllByText("Post to Slack…").length).toBeGreaterThan(1); // semantic-only hit, in the list and the fused order
    expect(screen.getByRole("link", { name: "Proof 50/50" })).toHaveAttribute("href", "/api/proofs/proof-1");
    expect(screen.getByText(/Filtered out — another vendor/)).toBeInTheDocument();
    expect(screen.getByText("What happened")).toBeInTheDocument();
    expect(screen.getByText(/awaiting approval/)).toBeInTheDocument();
  });

  it("says nothing is recorded on 404 and falls back to the fixture on failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 404, ok: false })));
    const { unmount } = render(<ShowQuery incidentId="chg-9" />);
    fireEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(await screen.findByText(/No match recorded/)).toBeInTheDocument();
    unmount();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    render(<ShowQuery incidentId="chg-1" fixture={mem} />);
    fireEvent.click(screen.getByRole("button", { name: /Show query/ }));
    expect(await screen.findByTestId("pipeline")).toBeInTheDocument();
  });
});
