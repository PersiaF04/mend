import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Break } from "./Break.tsx";

vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

describe("Break", () => {
  it("renders the fixture page with its primary action", () => {
    render(<MemoryRouter><Break /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Approve fix" })).toBeInTheDocument()
  });

  it("keeps the jargon behind a Details control (was web/break.html's check)", () => {
    const { container } = render(<MemoryRouter><Break /></MemoryRouter>);
    const details = container.querySelector("details");
    expect(details?.querySelector("summary")?.textContent).toBe("Details");
    expect(details?.textContent).toContain("subscription_details");
  });
});

describe("Break on the API (#640)", () => {
  it("proves the fix for the first impacted workflow and approves that proof", async () => {
    const proof = { _id: "proof-live", fixId: "fix-live", workflowId: "wf-acme-invoice", runs: [{ runId: "r1", passed: true, checks: [] }, { runId: "r2", passed: true, checks: [] }], passed: 2, failed: 0 };
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/impacts") return new Response(JSON.stringify([{ _id: "im-1", workflowId: "wf-acme-invoice" }]));
      if (url === "/api/proofs" && init?.method === "POST") return new Response(JSON.stringify(proof), { status: 201 });
      return new Response("{}", { status: 201 });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<MemoryRouter><Break /></MemoryRouter>);
    expect(await screen.findByText("All 2 now come out right.")).toBeInTheDocument();
    expect(JSON.parse(fetcher.mock.calls.find((c) => c[0] === "/api/proofs")![1]!.body as string)).toEqual({ workflowId: "wf-acme-invoice", fix: "structural" });
    fireEvent.click(screen.getByRole("button", { name: "Approve fix" }));
    await waitFor(() => expect(fetcher.mock.calls.some((c) => c[0] === "/api/approvals" && (c[1]!.body as string).includes("proof-live"))).toBe(true));
  });
});
