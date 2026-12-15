import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App.tsx";

const peek = { workspace: { name: "Acme Studio" }, inviter: { login: "persia" } };
const reply = (status: number, body: unknown = {}) => ({ ok: status < 400, status, json: async () => body }) as Response;
const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("invite-accept page", () => {
  it("names the workspace and inviter, then joins and lands on Clients", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) =>
      url.startsWith("/api/invites/") && init?.method === "POST" ? reply(200) : reply(200, peek),
    );
    vi.stubGlobal("fetch", f);
    at("/invite/signed-token");
    expect(await screen.findByRole("heading", { name: "Join Acme Studio" })).toBeInTheDocument();
    expect(screen.getByText("persia")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Join workspace" }));
    expect(await screen.findByRole("heading", { name: "Clients" })).toBeInTheDocument();
    expect(f).toHaveBeenCalledWith("/api/invites/signed-token");
    expect(f).toHaveBeenCalledWith("/api/invites/accept", expect.objectContaining({ body: JSON.stringify({ token: "signed-token" }) }));
  });

  it("shows an honest error when the token is invalid or expired", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(400)));
    at("/invite/bogus");
    expect(await screen.findByRole("heading", { name: "This link doesn't work" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join workspace" })).not.toBeInTheDocument();
  });

  it("turns a used invite (410 on accept) into the same honest error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => (init?.method === "POST" ? reply(410) : reply(200, peek))),
    );
    at("/invite/used-token");
    fireEvent.click(await screen.findByRole("button", { name: "Join workspace" }));
    expect(await screen.findByRole("heading", { name: "This link doesn't work" })).toBeInTheDocument();
  });

  it("offers a retry when the peek request can't reach the server", async () => {
    let peekFailed = false;
    const f = vi.fn(async (url: string) => {
      if (!peekFailed && url.startsWith("/api/invites/")) {
        peekFailed = true;
        throw new Error("offline");
      }
      return reply(200, peek);
    });
    vi.stubGlobal("fetch", f);
    at("/invite/flaky");
    expect(await screen.findByRole("heading", { name: "Can't reach Mend" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Join Acme Studio" })).toBeInTheDocument();
  });
});
