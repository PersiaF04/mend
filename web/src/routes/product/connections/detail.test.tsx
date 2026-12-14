import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionDetail } from "./detail.tsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const sample = {
  _id: "conn-1", workspaceId: "ws-1", clientId: "cli-1", platform: "n8n" as const,
  baseUrl: "https://acme.app.n8n.cloud", status: "error" as const,
  statusDetail: "the API key was rejected", secretLast4: "9f2a", createdAt: "2026-12-10T10:00:00Z",
};

const at = (id = "conn-1") =>
  render(
    <MemoryRouter initialEntries={[`/connections/${id}`]}>
      <Routes>
        <Route path="/connections/:id" element={<ConnectionDetail />} />
        <Route path="/connections" element={<p>connections list</p>} />
        <Route path="/sign-in" element={<p>sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("connection detail page", () => {
  it("loads the connection and re-tests via POST /api/connections/:id/test", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json([sample]))
      .mockResolvedValueOnce(Response.json({ ...sample, status: "connected", statusDetail: undefined, testedAt: "2026-12-14T12:00:00Z" }));
    at();
    expect(await screen.findByRole("heading", { name: "n8n connection" })).toBeInTheDocument();
    expect(screen.getByText("Not working")).toBeInTheDocument();
    expect(screen.getByText("9f2a")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/connections/conn-1/test", { method: "POST" });
  });

  it("rotates the API key via PATCH /api/connections/:id", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json([sample]))
      .mockResolvedValueOnce(Response.json({ ...sample, status: "untested", statusDetail: undefined, secretLast4: "7b3c" }));
    at();
    await screen.findByRole("heading", { name: "n8n connection" });
    const save = screen.getByRole("button", { name: "Save new key" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("New API key"), { target: { value: "n8n_new_key_7b3c" } });
    fireEvent.click(save);
    expect(await screen.findByText("7b3c")).toBeInTheDocument();
    expect(screen.getByText("Not tested yet")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/connections/conn-1", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey: "n8n_new_key_7b3c" }),
    });
  });

  it("prompts to sign in on 401 and shows not-found for unknown ids", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("{}", { status: 401 }));
    at();
    expect(await screen.findByText("Sign in to view this connection.")).toBeInTheDocument();
    cleanup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json([sample]));
    at("conn-missing");
    await waitFor(() => expect(screen.getByText("Connection not found.")).toBeInTheDocument());
  });
});
