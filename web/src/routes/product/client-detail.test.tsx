import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientDetailPage } from "./client-detail.tsx";

// NumberFlow is a custom element jsdom never upgrades — render the formatted value.
vi.mock("@number-flow/react", () => ({
  default: ({ value, format, locales }: { value: number; format?: Intl.NumberFormatOptions; locales?: string }) => (
    <span data-testid="number-flow">{new Intl.NumberFormat(locales, format).format(value)}</span>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const open = (id = "cl-acme") =>
  render(
    <MemoryRouter initialEntries={[`/clients/${id}`]}>
      <Routes>
        <Route path="/clients/:id" element={<ClientDetailPage />} />
        <Route path="/sign-in" element={<p>sign in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("client detail page (#240)", () => {
  it("renders client info, connections, workflows, reliability and incidents", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/clients/cl-acme") {
        return json({ _id: "cl-acme", workspaceId: "ws-1", name: "Acme Gym", reportEmail: "ops@acme.example", createdAt: "2026-01-01T00:00:00Z" });
      }
      if (url === "/api/connections?clientId=cl-acme") {
        return json([{ _id: "conn-1", workspaceId: "ws-1", clientId: "cl-acme", platform: "n8n", baseUrl: "https://n8n.acme.example", status: "untested", secretLast4: "4242", createdAt: "2026-01-01T00:00:00Z" }]);
      }
      if (url === "/api/workflows") {
        return json([
          { _id: "wf-1", platform: "n8n", externalId: "1", client: "Acme Gym", name: "Send invoice", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
          { _id: "wf-2", platform: "make", externalId: "2", client: "Other Client", name: "Unrelated", version: 1, vendors: [], fieldPaths: [], nodes: [] },
        ]);
      }
      if (url === "/api/clients/cl-acme/reliability") {
        return json({
          uptime90d: 0.996,
          series: [{ day: "2026-12-01", runs: 20, failed: 0, uptime: 1, uptime7d: 1 }, { day: "2026-12-02", runs: 20, failed: 1, uptime: 0.95, uptime7d: 0.99 }],
          incidents: [{ vendor: "stripe", change: "invoice.subscription moved", workflow: "Send invoice", platform: "n8n", detectedAt: "2026-12-02", minutesToProvenFix: 6, caughtBeforeCustomers: true, failedRuns: 0, fixedBy: "Priya Shah", approvedBy: "Tom Okafor" }],
        });
      }
      if (url === "/api/me") {
        return json({ user: { id: "u1", login: "priya", demo: false }, role: "engineer" });
      }
      if (url === "/api/connections/conn-1/test") {
        return json({ _id: "conn-1", workspaceId: "ws-1", clientId: "cl-acme", platform: "n8n", baseUrl: "https://n8n.acme.example", status: "connected", secretLast4: "4242", createdAt: "2026-01-01T00:00:00Z" });
      }
      return json({ error: { code: "not_found", message: "missing" } }, 404);
    });

    open();
    expect(await screen.findByRole("heading", { name: "Acme Gym" })).toBeInTheDocument();
    expect(screen.getByText(/ops@acme\.example/)).toBeInTheDocument();
    expect(screen.getByText("99.6%")).toBeInTheDocument();
    expect(screen.getByText("Send invoice")).toBeInTheDocument();
    expect(screen.queryByText("Unrelated")).not.toBeInTheDocument();
    expect(screen.getByText("Caught before customers")).toBeInTheDocument();

    // #988: the uptime rolls with CountUp; connection and workflow rows stagger in.
    expect(screen.getByTestId("number-flow")).toHaveTextContent("99.6%");
    expect(screen.getByText("Send invoice").closest("li")!.className).toContain("staggerItem");
    expect(screen.getByText(/n8n\.acme\.example/).closest("li")!.className).toContain("staggerItem");

    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    expect(await screen.findByText("Connected")).toBeInTheDocument();
  });

  it("holds the page's boxes with Skeletons while it loads (#988)", () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>(() => {}));
    const { container } = open();
    expect(screen.getByRole("status")).toHaveTextContent("Loading client…");
    expect(container.querySelector("[aria-busy='true']")).toBeInTheDocument();
    expect(container.querySelectorAll("[class*='skeleton']")).toHaveLength(5);
  });

  it("shows an honest empty state when the reliability endpoint is not live yet", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/clients/cl-acme") return json({ _id: "cl-acme", workspaceId: "ws-1", name: "Acme Gym", createdAt: "2026-01-01T00:00:00Z" });
      if (url === "/api/connections?clientId=cl-acme") return json([]);
      if (url === "/api/workflows") return json([]);
      return json({ error: { code: "not_found", message: "missing" } }, 404);
    });

    open();
    expect(await screen.findByText(/Reliability history isn't live/)).toBeInTheDocument();
    expect(screen.getByText("No platforms connected yet.")).toBeInTheDocument();
    expect(screen.getByText("No workflows tracked for this client yet.")).toBeInTheDocument();
  });

  it("prompts sign-in on 401 and shows not-found on 404", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: { code: "unauthenticated", message: "sign in" } }, 401));
    open();
    expect(await screen.findByRole("heading", { name: "Sign in to view this client" })).toBeInTheDocument();

    cleanup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: { code: "not_found", message: "no such client" } }, 404));
    open("cl-nope");
    expect(await screen.findByRole("heading", { name: "Client not found" })).toBeInTheDocument();
  });
});
