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

  it("lets a viewer read the card but not decide it (#259)", async () => {
    stubMe("viewer");
    page();
    expect(await screen.findByText("You need an engineer role to do this")).toBeInTheDocument();
    expect(screen.getByText(/Unpaid invoice reminders/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });
});
