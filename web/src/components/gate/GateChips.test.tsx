import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GateChips } from "./GateChips.tsx";

const allPass = {
  sameVendor: true,
  sameFieldSignature: true,
  priorFixApprovedBy: "Persia",
  priorFixApprovedAt: "2026-12-15T19:05:00Z",
  proofOnThisWorkflow: "50/50",
  undoReady: true,
};

describe("GateChips", () => {
  it("renders nothing until the engine sends a gate", () => {
    const { container } = render(<GateChips gate={null} />);
    expect(container).toBeEmptyDOMElement();
    const { container: c2 } = render(<GateChips />);
    expect(c2).toBeEmptyDOMElement();
  });

  it("shows one row of plain-word chips when every check passed", () => {
    render(<GateChips gate={allPass} />);
    expect(screen.getByText("same vendor")).toBeInTheDocument();
    expect(screen.getByText("same field")).toBeInTheDocument();
    expect(screen.getByText(/approved by Persia 19:05/)).toBeInTheDocument();
    expect(screen.getByText("proof 50/50 on this workflow")).toBeInTheDocument();
    expect(screen.getByText("undo ready")).toBeInTheDocument();
    expect(screen.queryByText("Needs approval")).not.toBeInTheDocument();
  });

  it("says Needs approval when any chip fails", () => {
    render(<GateChips gate={{ ...allPass, undoReady: false }} />);
    expect(screen.getByText("Needs approval")).toBeInTheDocument();
  });
});
