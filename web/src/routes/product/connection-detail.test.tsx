import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectionView } from "@core/types";
import { ConnectionDetail } from "./connection-detail.tsx";

afterEach(cleanup); // vitest runs globals:false, so RTL's auto-cleanup never registers

const conn: ConnectionView = {
  _id: "conn-1",
  workspaceId: "ws-1",
  clientId: "cl-1",
  platform: "n8n",
  baseUrl: "https://acme.app.n8n.cloud",
  status: "error",
  statusDetail: "the API key was rejected",
  testedAt: new Date("2026-01-12T14:32:00Z"),
  secretLast4: "a1b2",
  createdAt: new Date("2026-01-01T00:00:00Z"),
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Fakes the product API: keys are "METHOD /path" → response body. */
const serve = (routes: Record<string, unknown>) => {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = routes[`${init?.method ?? "GET"} ${String(input)}`];
    return body === undefined ? json({ error: { message: "not found" } }, 404) : json(body);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
};

const ok = {
  "GET /api/connections": [conn],
  "GET /api/clients/cl-1": { _id: "cl-1", workspaceId: "ws-1", name: "Acme Gym", createdAt: conn.createdAt },
};

const at = (id = conn._id) =>
  render(
    <MemoryRouter initialEntries={[`/connections/${id}`]}>
      <Routes>
        <Route path="/connections/:id" element={<ConnectionDetail />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the connection detail page", () => {
  it("shows the connection's platform, client, status and key hint", async () => {
    serve(ok);
    at();
    expect(await screen.findByRole("heading", { name: "Acme Gym's n8n" })).toBeInTheDocument();
    expect(screen.getByText("something's wrong")).toBeInTheDocument();
    expect(screen.getByText("the API key was rejected")).toBeInTheDocument();
    expect(screen.getByText("API key ····a1b2")).toBeInTheDocument();
  });

  it("re-tests the connection and swaps the status pill", async () => {
    const api = serve({ ...ok, "POST /api/connections/conn-1/test": { ...conn, status: "connected", statusDetail: undefined } });
    at();
    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));
    expect(await screen.findByText("connected")).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith("/api/connections/conn-1/test", expect.objectContaining({ method: "POST" }));
  });

  it("rotates the key: PATCHes the new key and shows the new last 4", async () => {
    const api = serve({ ...ok, "PATCH /api/connections/conn-1": { ...conn, status: "untested", secretLast4: "9z8y" } });
    at();
    fireEvent.click(await screen.findByRole("button", { name: "Rotate key" }));
    fireEvent.change(screen.getByLabelText(/New API key/), { target: { value: "brand-new-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Save new key" }));

    expect(await screen.findByRole("status")).toHaveTextContent("key saved — it now ends 9z8y");
    expect(screen.getByText("API key ····9z8y")).toBeInTheDocument();
    expect(screen.getByText("not tested yet")).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith(
      "/api/connections/conn-1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ apiKey: "brand-new-secret" }) }),
    );
  });

  it("says so plainly when the id matches nothing", async () => {
    serve({ "GET /api/connections": [] });
    at("conn-nope");
    expect(await screen.findByText("no connection with that id")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "all connections" })).toHaveAttribute("href", "/connections");
  });
});
