import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientDetail } from "./ClientDetail.tsx";

afterEach(cleanup);

const client = { _id: "cl-1", workspaceId: "ws-1", name: "Acme Gym", contactEmail: "sam@acme.test", createdAt: "2026-01-01T00:00:00Z" };
const conn = { _id: "cn-1", workspaceId: "ws-1", clientId: "cl-1", platform: "n8n", baseUrl: "https://n8n.acme.test", status: "connected", secretLast4: "9f2a", createdAt: "2026-01-01T00:00:00Z" };
const invoice = { _id: "wf-1", platform: "n8n", externalId: "x1", client: "Acme Gym", name: "Send invoice", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] };
const other = { ...invoice, _id: "wf-2", client: "Bloom Dental", name: "Book visit", platform: "make" };

function stub(routes: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
      return Promise.resolve({ ok: !!hit, json: () => Promise.resolve(hit?.[1]) }) as unknown as Response;
    }),
  );
}

const at = () =>
  render(
    <MemoryRouter initialEntries={["/clients/cl-1"]}>
      <Routes>
        <Route path="/clients/:id" element={<ClientDetail />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the client page", () => {
  it("shows the client, its workflows, connections, reliability and incidents", async () => {
    stub({ "/api/clients/cl-1": client, "/api/connections?clientId=cl-1": [conn], "/api/workflows": [invoice, other] });
    at();
    expect(await screen.findByRole("heading", { name: "Acme Gym" })).toBeInTheDocument();
    expect(screen.getByText("Send invoice")).toBeInTheDocument();
    expect(screen.queryByText("Book visit")).not.toBeInTheDocument();
    expect(screen.getByText(/connected · key …9f2a/)).toBeInTheDocument();
    expect(screen.getByText(/went through in the last 30 days/)).toBeInTheDocument();
    expect(screen.getByText(/could break Send invoice/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect a platform" })).toHaveAttribute("href", "/onboarding/connect");
  });

  it("says so when the client can't be loaded", async () => {
    stub({});
    at();
    expect(await screen.findByText(/couldn't load this client/)).toBeInTheDocument();
  });
});
