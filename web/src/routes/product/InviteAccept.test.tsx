import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteAccept } from "./InviteAccept.tsx";

const PREVIEW = { workspace: "Northlight", inviter: "Priya Shah", role: "engineer" };
const jsonRes = (ok: boolean, status: number, body: unknown) =>
  Promise.resolve({ ok, status, json: () => Promise.resolve(body) } as Response);

const at = (path = "/invite/tok_abc") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/invite/:token" element={<InviteAccept />} />
        <Route path="/clients" element={<p>Clients page</p>} />
        <Route path="/sign-in" element={<p>Sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("InviteAccept", () => {
  it("shows workspace and inviter from GET /api/invites/:token", async () => {
    const fetchMock = vi.fn(() => jsonRes(true, 200, PREVIEW));
    vi.stubGlobal("fetch", fetchMock);
    at();
    expect(await screen.findByRole("heading", { name: "Join Northlight" })).toBeInTheDocument();
    expect(screen.getByText(/Priya Shah invited you to join Northlight as engineer/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/invites/tok_abc");
  });

  it("posts POST /api/invites/accept on Join and navigates to /clients", async () => {
    const fetchMock = vi.fn((url: string) =>
      jsonRes(true, 200, url === "/api/invites/accept" ? { workspaceId: "ws_1", role: "engineer" } : PREVIEW),
    );
    vi.stubGlobal("fetch", fetchMock);
    at();
    fireEvent.click(await screen.findByRole("button", { name: "Join workspace" }));
    expect(await screen.findByText("Clients page")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "tok_abc" }),
    });
  });

  it("shows an honest error for invalid or expired invites", async () => {
    vi.stubGlobal("fetch", vi.fn(() => jsonRes(false, 400, { error: { code: "invite_invalid", message: "this invite link is invalid or has expired" } })));
    at("/invite/bad_tok");
    expect(await screen.findByRole("alert")).toHaveTextContent("this invite link is invalid or has expired");
    expect(screen.queryByRole("button", { name: "Join workspace" })).not.toBeInTheDocument();
  });

  it("shows an honest error when accepting fails", async () => {
    const fetchMock = vi.fn((url: string) =>
      url === "/api/invites/accept"
        ? jsonRes(false, 410, { error: { code: "invite_used", message: "this invite was already used or revoked" } })
        : jsonRes(true, 200, PREVIEW),
    );
    vi.stubGlobal("fetch", fetchMock);
    at("/invite/used_tok");
    fireEvent.click(await screen.findByRole("button", { name: "Join workspace" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("this invite was already used or revoked");
  });
});
