import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StageEvent } from "../../lib/useEvents.ts";
import { EvidenceTimeline } from "./EvidenceTimeline.tsx";

const ev = (stage: string, doc: unknown): StageEvent => ({ stage, collection: stage, doc });

const impact = {
  _id: "imp-1", changeId: "chg-1", workflowId: "wf-1", client: "Acme Ltd", platform: "n8n",
  node: "Read invoice", fieldPath: "invoice.subscription", severity: "high",
  detectedAt: "2026-12-15T14:02:11Z",
};
const match = { _id: "m-1", fixId: "fix-1", workflowId: "wf-1", score: 0.91 };
const proof = {
  _id: "p-1", fixId: "fix-1", workflowId: "wf-1", mode: "offline",
  passed: 47, failed: 0, verdict: "green",
  runs: Array.from({ length: 47 }, (_, i) => ({ runId: `r${i}`, passed: true, checks: [] })),
  createdAt: "2026-12-15T14:02:40Z",
};
const approval = { _id: "a-1", fixId: "fix-1", proofId: "p-1", decision: "approved", by: "Persia", channel: "phone", decidedAt: "2026-12-15T14:03:02Z" };

describe("EvidenceTimeline", () => {
  it("waits quietly before the first event", () => {
    render(<EvidenceTimeline events={[]} />);
    expect(screen.getByText(/Waiting for the first event/)).toBeInTheDocument();
  });

  it("shows the pipeline beats in order and ends pending a fresh run", () => {
    render(
      <EvidenceTimeline
        events={[ev("approved", approval), ev("proved", proof), ev("matched", match), ev("flagged", impact)]}
      />,
    );
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels[0]).toMatch(/Detected — Acme Ltd · Read invoice/);
    expect(labels[1]).toMatch(/Evidence — Read invoice reads invoice\.subscription/);
    expect(labels[2]).toMatch(/Matched past fix · score 0\.91/);
    expect(labels[3]).toMatch(/Proved 47\/47 · 0 messages sent/);
    expect(labels[4]).toMatch(/Approved by Persia \(phone\)/);
    expect(screen.getByText("Fresh run — waiting")).toBeInTheDocument();
  });

  it("hides the 0-messages claim for live-mode proofs", () => {
    render(<EvidenceTimeline events={[ev("proved", { ...proof, mode: "live" })]} />);
    expect(screen.getByText(/Proved 47\/47/)).toBeInTheDocument();
    expect(screen.queryByText(/0 messages sent/)).not.toBeInTheDocument();
  });
});
