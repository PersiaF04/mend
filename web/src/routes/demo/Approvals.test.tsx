import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Approvals } from "./Approvals.tsx";
import { RoleProvider } from "../../components/product/RoleGate.tsx";

/** /api/me answers with `role`; every other call is unreachable → fixture fallback. */
const stubMe = (role: string) =>
  vi.stubGlobal("fetch", (url: RequestInfo | URL) =>
    String(url) === "/api/me"
      ? Promise.resolve(new Response(JSON.stringify({ role })))
      : Promise.reject(new Error("offline")));

/** /api answers live: one impact's change has a parked incident still waiting on a person. */
const stubLive = () =>
  vi.stubGlobal("fetch", (url: RequestInfo | URL) => {
    const u = String(url);
    const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
    if (u === "/api/me") return ok({ role: "engineer" });
    if (u === "/api/impacts")
      return ok([{ _id: "impact-1", changeId: "chg-1", workflowId: "wf-1", client: "Acme Ltd", platform: "n8n", node: "Read invoice", fieldPath: "invoice.subscription", detectedAt: "2026-12-14T12:00:00Z" }]);
    if (u === "/api/workflows")
      return ok([{ _id: "wf-1", platform: "n8n", externalId: "wf-1", client: "Acme Ltd", name: "Renewal alerts", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] }]);
    if (u === "/api/incidents/chg-1")
      return ok({
        status: "waiting_for_approval",
        pending: {
          changeId: "chg-1",
          patch: { summary: "Read the subscription id from its new Stripe location." },
          proof: { _id: "proof-1", fixId: "fix-1", workflowId: "wf-1", runs: [{ runId: "r1", passed: true, checks: [] }, { runId: "r2", passed: true, checks: [] }], passed: 2, failed: 0, verdict: "green" },
        },
      });
    if (u === "/api/approvals") return ok({ approvals: [] });
    return Promise.reject(new Error("offline"));
  });

const page = () =>
  render(
    <MemoryRouter>
      <RoleProvider>
        <Approvals />
      </RoleProvider>
    </MemoryRouter>,
  );

describe("Approvals", () => {
  it("renders the pending card with its approve action for an engineer", async () => {
    stubMe("engineer");
    page();
    expect(await screen.findByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByText(/Unpaid invoice reminders/)).toBeInTheDocument();
  });

  it("staggers the queue then the decided rows in on first load (#988)", async () => {
    stubMe("engineer");
    const { container } = page();
    await screen.findByRole("button", { name: "Approve" });
    const rows = [...container.querySelectorAll<HTMLElement>("ul > li")];
    expect(rows.length).toBe(2); // one waiting card, one decided row
    for (const r of rows) expect(r.className).toContain("staggerItem");
    expect(rows.map((r) => r.style.animationDelay)).toEqual(["0ms", "20ms"]);
  });

  it("lets a viewer read the card but not decide it (#259)", async () => {
    stubMe("viewer");
    page();
    expect(await screen.findByText("You need an engineer role to do this")).toBeInTheDocument();
    expect(screen.getByText(/Unpaid invoice reminders/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("renders a parked incident's real fix, not the fixture, when the API is live", async () => {
    stubLive();
    page();
    expect(await screen.findByText(/Acme Ltd · Renewal alerts/)).toBeInTheDocument();
    expect(screen.getByText(/2\/2 come out right/)).toBeInTheDocument();
    expect(screen.queryByText(/Unpaid invoice reminders/)).not.toBeInTheDocument();
    expect(screen.queryByText("Example data")).not.toBeInTheDocument();
  });
});
