import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Profile } from "./Profile.tsx";

const ME = {
  user: { id: "github:7", login: "persia", demo: false },
  workspace: { name: "Acme Agency" },
  role: "owner",
};

const ok = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response);

const at = () =>
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/sign-in" element={<p>Sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Profile", () => {
  it("shows the signed-in user's login, role and workspace", async () => {
    const fetchMock = vi.fn(() => ok(ME));
    vi.stubGlobal("fetch", fetchMock);
    at();
    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(screen.getByText("persia")).toBeInTheDocument();
    expect(screen.getByText("owner · Acme Agency")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/me");
  });

  it("lists active sessions with device and when", async () => {
    vi.stubGlobal("fetch", vi.fn(() => ok(ME)));
    at();
    await screen.findByRole("heading", { name: "Profile" });
    expect(screen.getByRole("heading", { name: "Active sessions" })).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByText("iPhone · Safari")).toBeInTheDocument();
  });

  it("signs out via POST /api/auth/signout and lands on /sign-in", async () => {
    const fetchMock = vi.fn((url: string) => ok(url === "/api/me" ? ME : { ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    at();
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Sign in page")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signout", { method: "POST" });
  });

  it("offers a sign-in link when /api/me fails", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false, status: 401 } as Response)));
    at();
    expect(await screen.findByRole("link", { name: "Sign in again" })).toBeInTheDocument();
  });
});
