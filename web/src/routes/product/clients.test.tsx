import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientList, Clients } from "./clients.tsx";

afterEach(cleanup); // vitest globals are off, so RTL's auto-cleanup doesn't run

const at = (ui: ReactElement, path = "/clients") => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

describe("clients", () => {
  it("lists the fixture clients with their workflow counts", () => {
    at(<Clients />);
    for (const name of ["Acme Gym", "Bloom Dental", "Kite SaaS"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getAllByText(/1 automation broke — the other 2 ran fine/)).toHaveLength(3);
  });

  it("shows the empty state when the fixture list is filtered empty", () => {
    at(<ClientList clients={[]} workflows={[]} />);
    expect(screen.getByText(/No clients yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "add your first client" })).toHaveAttribute("href", "/onboarding/client");
  });

  it("opens a client's detail when its card is clicked", () => {
    at(<Clients />);
    fireEvent.click(screen.getByRole("link", { name: /Acme Gym/ }));
    expect(screen.getByRole("heading", { name: "Acme Gym" })).toBeInTheDocument();
    expect(screen.getByText(/sam@acmegym\.co/)).toBeInTheDocument();
    expect(screen.getByText("Sends the invoice when a job is marked done")).toBeInTheDocument();
  });

  it("shows the broken message and the fix on the detail view", () => {
    at(<Clients />, "/clients?id=cl-acme");
    expect(screen.getByText(/Invoice total:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the fix" })).toBeInTheDocument();
    expect(screen.getByText("90-day reliability")).toBeInTheDocument();
  });
});

describe("clients on the API (#640)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists the workspace's clients and automations, flags the impacted one, no Example data", async () => {
    const body: Record<string, unknown> = {
      "/api/clients": [{ _id: "cl-pine", workspaceId: "ws-northlight", name: "Pine Yoga", createdAt: "2026-01-01" }],
      "/api/workflows": [{ _id: "wf-pine-1", client: "Pine Yoga", name: "Class reminder", platform: "zapier" }],
      "/api/impacts": [{ _id: "im-1", workflowId: "wf-pine-1" }],
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    at(<Clients />);
    expect(await screen.findByText("Pine Yoga")).toBeInTheDocument();
    expect(await screen.findByText("Needs fixing")).toBeInTheDocument();
    expect(screen.queryByText("Acme Gym")).toBeNull();
    expect(screen.queryByText("Example data")).toBeNull();
  });

  it("greets a brand-new workspace when the API returns no clients (#258)", async () => {
    const body: Record<string, unknown> = {
      "/api/clients": [],
      "/api/workflows": [],
      "/api/impacts": [],
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(body[url]))));
    at(<Clients />);
    // the guided empty state is the whole page — its heading is the only h1
    expect(await screen.findByRole("heading", { name: "Nothing here yet" })).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual(["Add a client", "Connect a platform", "Run your first scan"]);
    expect(screen.getByRole("link", { name: "Add a client" })).toHaveAttribute("href", "/onboarding/client");
    expect(screen.queryByText("Acme Gym")).toBeNull();
    expect(screen.queryByText("Example data")).toBeNull();
  });
  it("never mixes example clients with a live empty workflow list (bare names, Arya's clip)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === "/api/clients" ? new Response("{}", { status: 500 }) : new Response("[]")));
    at(<Clients />);
    expect(await screen.findByText("Example data")).toBeInTheDocument();
    expect(await screen.findByText("Acme Gym")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(3);
  });
});
