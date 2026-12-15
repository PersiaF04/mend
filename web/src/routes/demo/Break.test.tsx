import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Break } from "./Break.tsx";
import { RoleProvider } from "../../components/product/RoleGate.tsx";

// Signed in as an engineer so the approve gate opens; every other call is offline.
vi.stubGlobal("fetch", (url: RequestInfo | URL) =>
  String(url) === "/api/me"
    ? Promise.resolve(new Response(JSON.stringify({ role: "engineer" })))
    : Promise.reject(new Error("offline")));
vi.stubGlobal("EventSource", class { addEventListener() {} close() {} });

describe("Break", () => {
  it("shows the automation as a canvas, the field diff, and the proof wall", async () => {
    render(<MemoryRouter><RoleProvider><Break /></RoleProvider></MemoryRouter>);
    // the canvas names the real nodes
    for (const n of ["Trigger", "Vendor API", "Format", "Slack"]) expect(screen.getByText(n)).toBeInTheDocument();
    // the inspector carries the field-level diff in monospace
    expect(screen.getByText(/- \{\{ \$json\.subscription \}\}/)).toBeInTheDocument();
    expect(screen.getByText(/\+ \{\{ \$json\.parent\.subscription_details\.subscription \}\}/)).toBeInTheDocument();
    // the gate opens once /api/me has answered
    expect(await screen.findByRole("button", { name: "Approve fix" })).toBeInTheDocument();
    // the technical proof stays behind Show details until asked for
    expect(screen.getByText(/Show details/)).toBeInTheDocument();
    expect(screen.queryByTestId("pipeline")).not.toBeInTheDocument();
  });
});
