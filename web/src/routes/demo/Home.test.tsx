import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Home } from "./Home.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Home", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "See the fix" })).toBeInTheDocument()
  });
});

describe("Home on the API (#640)", () => {
  it("renders the demo workspace's data and drops the Example data tag", async () => {
    const body: Record<string, unknown> = {
      "/api/workflows": [{ _id: "wf-1", client: "Acme Gym", name: "Send invoice", platform: "n8n" }, { _id: "wf-2", client: "Kite SaaS", name: "MRR to Sheets", platform: "make" }],
      "/api/impacts": [{ _id: "im-1", workflowId: "wf-1" }],
      "/api/approvals": { approvals: [] },
      "/api/me": { user: { login: "demo" } },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(await screen.findByText("MRR to Sheets")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Send invoice" })).toBeInTheDocument();
    expect(screen.queryByText("Example data")).toBeNull();
  });
});
