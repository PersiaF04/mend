import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoleProvider, RequireRole, useRole } from "./RoleGate.tsx";

afterEach(cleanup);
afterEach(() => vi.unstubAllGlobals());

const stubMe = (body: { ok: boolean; json: () => Promise<unknown> } | Error) => {
  const fetchMock = body instanceof Error ? vi.fn().mockRejectedValue(body) : vi.fn().mockResolvedValue(body);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const me = (role: unknown) => ({ ok: true, json: () => Promise.resolve({ role }) });

const gate = (min: "owner" | "engineer" | "viewer") => (
  <RoleProvider>
    <RequireRole min={min}>
      <button type="button">Approve</button>
    </RequireRole>
  </RoleProvider>
);

const denied = (min: string) => `You need ${/^[aeiou]/i.test(min) ? "an" : "a"} ${min} role to do this`;

describe("RoleProvider + useRole", () => {
  it("fetches /api/me once and shares the role with every gate", async () => {
    const fetchMock = stubMe(me("engineer"));
    render(
      <RoleProvider>
        <RequireRole min="engineer">
          <button type="button">Approve</button>
        </RequireRole>
        <RequireRole min="engineer">
          <button type="button">Apply fix</button>
        </RequireRole>
      </RoleProvider>,
    );
    expect(await screen.findByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply fix" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/me");
  });

  it("defaults to viewer when /api/me fails or answers with no usable role", async () => {
    for (const bad of [new Error("network down"), { ok: false, json: () => Promise.resolve({}) }, me(null), me("superadmin")]) {
      stubMe(bad);
      const probe = render(
        <RoleProvider>
          <RoleProbe />
        </RoleProvider>,
      );
      expect(await screen.findByText("role:viewer")).toBeInTheDocument();
      probe.unmount();
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("exposes the role from /api/me to useRole consumers", async () => {
    stubMe(me("owner"));
    render(
      <RoleProvider>
        <RoleProbe />
      </RoleProvider>,
    );
    expect(await screen.findByText("role:owner")).toBeInTheDocument();
  });
});

function RoleProbe() {
  const { role } = useRole();
  return <p>role:{role}</p>;
}

describe("RequireRole", () => {
  it("renders nothing while /api/me is still in flight", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    render(gate("viewer"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(/role to do this/)).not.toBeInTheDocument();
  });

  it("lets an owner through an engineer gate", async () => {
    stubMe(me("owner"));
    render(gate("engineer"));
    expect(await screen.findByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("lets an engineer through an engineer gate but not an owner gate", async () => {
    stubMe(me("engineer"));
    render(gate("owner"));
    expect(await screen.findByText(denied("owner"))).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("blocks a viewer from an engineer gate with a plain note", async () => {
    stubMe(me("viewer"));
    render(gate("engineer"));
    expect(await screen.findByText(denied("engineer"))).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("fails closed to viewer outside a RoleProvider", () => {
    render(
      <RequireRole min="viewer">
        <button type="button">Approve</button>
      </RequireRole>,
    );
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });
});
