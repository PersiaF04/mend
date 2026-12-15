import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Approve } from "./Approve.tsx";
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
        <Approve />
      </RoleProvider>
    </MemoryRouter>,
  );

// Real clock: vitest 3 + React 19 stalls fake-timer effect→setTimeout cascades.
// 50 fixture runs at 120ms a beat — Approve only arms when the last flips (~6s).
describe("Approve", () => {
  it("keeps Approve dimmed until the proof finishes, then lights it", async () => {
    stubMe("engineer");
    page();
    expect(await screen.findByRole("button", { name: "Approve — checking the proof first" })).toBeDisabled();
    expect(
      await screen.findByRole("button", { name: "Approve" }, { timeout: 10000 }),
    ).toBeEnabled();
  }, 12000);

  it("shows a viewer the gate note instead of the decision buttons (#259)", async () => {
    stubMe("viewer");
    page();
    expect(await screen.findByText("You need an engineer role to do this")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });
});
