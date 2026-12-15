import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FlowCanvas } from "./FlowCanvas.tsx";

// No real SSE in tests — EventSource is absent, so the feed stays idle.
vi.stubGlobal("EventSource", undefined);

afterEach(cleanup);

const nodes = [
  { label: "Trigger" },
  { label: "Vendor API", sub: "Stripe", mark: "n8n" as const },
  { label: "Format", sub: "Read invoice", mark: "n8n" as const },
  { label: "Slack", sub: "#renewals" },
];

describe("FlowCanvas", () => {
  it("draws the workflow nodes with platform marks and names the failing edge", () => {
    const { container } = render(<FlowCanvas nodes={nodes} failEdge={2} />);
    for (const n of ["Trigger", "Vendor API", "Format", "Slack"]) expect(screen.getByText(n)).toBeInTheDocument();
    expect(container.querySelectorAll("[class*='mark_']")).toHaveLength(2);
    expect(screen.getByText(/Vendor API.*to.*Format|Vendor API to Format/)).toBeInTheDocument();
  });

  it("pulses nothing while no real events have crossed", () => {
    const { container } = render(<FlowCanvas nodes={nodes} failEdge={2} />);
    expect(container.querySelectorAll("[class*='edgePulse']")).toHaveLength(0);
  });
});
